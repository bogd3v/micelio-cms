/**
 * article-stat service: visitors per article translation, synced from Umami.
 */

import { factories } from '@strapi/strapi'
import { ARTICLE_STAT_UID, ARTICLE_UID } from '../../../constants/uids'
import type {
  PopularArticle,
  PopularOptions,
  StatsSummary,
  SyncReport,
  UmamiConfig,
} from '../../../types/article-stat'
import { parseFrontendArticlePath } from '../../../utils/frontend-url'
import { callMethod, memberOf } from '../../../utils/shape'
import {
  fetchPathVisitors,
  fetchWebsiteTotals,
  isUmamiConfigured,
  type PathVisitors,
} from '../utils/umami-client'

/** Number of articles `popular` returns when the caller gives no usable limit. */
export const POPULAR_DEFAULT_LIMIT = 5
/** Largest number of articles `popular` returns; a higher limit is clamped to it. */
export const POPULAR_MAX_LIMIT = 50
const DAY_MS = 24 * 60 * 60 * 1000
const RECENT_WINDOW_MS = 30 * DAY_MS
const SUMMARY_TOP = 5

/** A row of the table, with its values as the database layer answers them. */
interface StatRow {
  id: unknown
  articleDocumentId: unknown
  articleLocale: unknown
  views: unknown
  views30d: unknown
  syncedAt: unknown
}

const keyOf = (documentId: unknown, locale: unknown) =>
  `${String(documentId)}\u0000${String(locale)}`

function statRowOf(row: unknown): StatRow {
  const read = (key: string) => memberOf(row, key, ARTICLE_STAT_UID)
  return {
    id: read('id'),
    articleDocumentId: read('articleDocumentId'),
    articleLocale: read('articleLocale'),
    views: read('views'),
    views30d: read('views30d'),
    syncedAt: read('syncedAt'),
  }
}

export default factories.createCoreService(ARTICLE_STAT_UID, ({ strapi }) => ({
  /**
   * Pulls the visitors of every path from Umami (all time and last 30 days)
   * and writes one row per published article translation. Returns null when
   * Umami isn't configured; throws when Umami fails, leaving the rows as they were.
   */
  async sync(now: number = Date.now()): Promise<SyncReport | null> {
    const config = strapi.config.get<UmamiConfig>('umami')
    if (!isUmamiConfigured(config)) return null

    const [allTime, recent] = await Promise.all([
      fetchPathVisitors(config, { startAt: 0, endAt: now }),
      fetchPathVisitors(config, { startAt: now - RECENT_WINDOW_MS, endAt: now }),
    ])

    // Published translations by locale + slug. db.query returns draft and
    // published rows; only the published ones have publishedAt.
    const published: unknown[] = await strapi.db.query(ARTICLE_UID).findMany({
      select: ['documentId', 'slug', 'locale'],
      where: { publishedAt: { $notNull: true } },
    })
    const byPath = new Map<string, string>()
    const counts = new Map<string, { views: number; views30d: number }>()
    for (const row of published) {
      const slug = memberOf(row, 'slug', ARTICLE_UID)
      // Converted before the check below narrows the type; the check reads the value as stored.
      const slugText = String(slug)
      if (!slug) continue
      const locale = String(memberOf(row, 'locale', ARTICLE_UID))
      const key = keyOf(memberOf(row, 'documentId', ARTICLE_UID), locale)
      byPath.set(`${locale}\u0000${slugText}`, key)
      counts.set(key, { views: 0, views30d: 0 })
    }

    let matchedPaths = 0
    let otherPaths = 0
    const add = (rows: PathVisitors[], field: 'views' | 'views30d') => {
      for (const { path, visitors } of rows) {
        const parsed = parseFrontendArticlePath(path)
        const key = parsed && byPath.get(`${parsed.locale}\u0000${parsed.slug}`)
        const total = key ? counts.get(key) : undefined
        if (!total) {
          if (field === 'views') otherPaths += 1
          continue
        }
        if (field === 'views') matchedPaths += 1
        // `/blog/x` and `/blog/x/` are separate paths in Umami: add them up.
        total[field] += visitors
      }
    }
    add(allTime, 'views')
    add(recent, 'views30d')

    const syncedAt = new Date(now).toISOString()
    const stats = strapi.db.query(ARTICLE_STAT_UID)
    const rows: unknown[] = await stats.findMany({ orderBy: { id: 'asc' } })
    const existing = rows.map(statRowOf)
    const seen = new Set<string>()
    const stale: unknown[] = []

    for (const row of existing) {
      const key = keyOf(row.articleDocumentId, row.articleLocale)
      const next = counts.get(key)
      // Unpublished or deleted articles, and duplicates of a key already seen.
      if (!next || seen.has(key)) {
        stale.push(row.id)
        continue
      }
      seen.add(key)
      await stats.update({ where: { id: row.id }, data: { ...next, syncedAt } })
    }
    for (const [key, next] of counts) {
      if (seen.has(key)) continue
      const [articleDocumentId, articleLocale] = key.split('\u0000')
      await stats.create({ data: { articleDocumentId, articleLocale, ...next, syncedAt } })
    }
    if (stale.length > 0) await stats.deleteMany({ where: { id: { $in: stale } } })

    return { articles: counts.size, matchedPaths, otherPaths }
  },

  /** Published articles of a locale, most visited first; articles without visitors are left out. */
  async popular({ locale, period = '30d', limit = POPULAR_DEFAULT_LIMIT }: PopularOptions = {}) {
    const resolvedLocale: unknown =
      locale ||
      (await callMethod(
        strapi.plugin('i18n').service('locales'),
        'getDefaultLocale',
        "the i18n plugin's locales"
      ))
    const column = period === 'all' ? 'views' : 'views30d'

    const rows: unknown[] = await strapi.db.query(ARTICLE_STAT_UID).findMany({
      where: { articleLocale: resolvedLocale, [column]: { $gt: 0 } },
      orderBy: [{ [column]: 'desc' }, { id: 'asc' }],
    })
    const stats = rows.map(statRowOf)
    const syncedAt = stats.reduce<unknown>(
      (latest, row) => (row.syncedAt && (!latest || row.syncedAt > latest) ? row.syncedAt : latest),
      null
    )
    if (stats.length === 0) return { data: [], locale: resolvedLocale, syncedAt }

    // `''` when no default locale is stored: the Document Service reads it as that locale.
    const askedLocale: unknown = resolvedLocale ?? ''
    const articles = await strapi.documents(ARTICLE_UID).findMany({
      status: 'published',
      locale: String(askedLocale),
      fields: ['slug', 'title', 'description', 'publishedAt', 'locale'],
      populate: { category: { fields: ['slug', 'name'] } },
      filters: { documentId: { $in: stats.map((row) => String(row.articleDocumentId)) } },
    })
    // Looked up with the stored value, whatever it holds.
    const byId = new Map<unknown, (typeof articles)[number]>(
      articles.map((article) => [article.documentId, article])
    )

    const data: PopularArticle[] = []
    for (const row of stats) {
      const article = byId.get(row.articleDocumentId)
      if (!article) continue
      data.push({
        documentId: article.documentId,
        slug: article.slug,
        title: article.title,
        description: article.description,
        publishedAt: article.publishedAt,
        locale: article.locale,
        category: article.category
          ? { slug: article.category.slug, name: article.category.name }
          : null,
        views: row[column] ?? 0,
      })
      if (data.length >= Math.min(Math.max(1, limit), POPULAR_MAX_LIMIT)) break
    }
    return { data, locale: resolvedLocale, syncedAt }
  },

  /**
   * Admin homepage widget: the most visited translations of the last 30 days
   * (every locale, from the synced rows) and the whole site's totals for the
   * last 7 and 30 days, read live from Umami. A failing Umami only drops the totals.
   */
  async summary(now: number = Date.now()): Promise<StatsSummary> {
    const config = strapi.config.get<UmamiConfig>('umami')
    const configured = isUmamiConfigured(config)

    const statRows: unknown[] = await strapi.db.query(ARTICLE_STAT_UID).findMany({
      where: { views30d: { $gt: 0 } },
      orderBy: [{ views30d: 'desc' }, { id: 'asc' }],
    })
    const stats = statRows.map(statRowOf)
    const syncedAt = stats.reduce<unknown>(
      (latest, row) => (row.syncedAt && (!latest || row.syncedAt > latest) ? row.syncedAt : latest),
      null
    )

    const titles = new Map<string, unknown>()
    if (stats.length > 0) {
      const rows: unknown[] = await strapi.db.query(ARTICLE_UID).findMany({
        select: ['documentId', 'locale', 'title'],
        where: {
          publishedAt: { $notNull: true },
          documentId: { $in: stats.map((row) => row.articleDocumentId) },
        },
      })
      for (const row of rows) {
        const read = (key: string) => memberOf(row, key, ARTICLE_UID)
        titles.set(keyOf(read('documentId'), read('locale')), read('title'))
      }
    }
    const top = stats
      .filter((row) => titles.has(keyOf(row.articleDocumentId, row.articleLocale)))
      .slice(0, SUMMARY_TOP)
      .map((row) => ({
        documentId: row.articleDocumentId,
        locale: row.articleLocale,
        title: titles.get(keyOf(row.articleDocumentId, row.articleLocale)) ?? null,
        views30d: row.views30d ?? 0,
      }))

    let totals: StatsSummary['totals'] = null
    if (configured) {
      try {
        const [last7d, last30d] = await Promise.all([
          fetchWebsiteTotals(config, { startAt: now - 7 * DAY_MS, endAt: now }),
          fetchWebsiteTotals(config, { startAt: now - RECENT_WINDOW_MS, endAt: now }),
        ])
        totals = { last7d, last30d }
      } catch (error) {
        strapi.log.warn(`[umami] could not read the site totals: ${String(error)}`)
      }
    }

    const dashboardUrl =
      configured && config.publicUrl
        ? new URL(`/websites/${encodeURIComponent(config.websiteId)}`, config.publicUrl).href
        : null

    return { configured, top, totals, syncedAt, dashboardUrl }
  },
}))
