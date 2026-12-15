/**
 * article service.
 */

import { factories } from '@strapi/strapi'
import { ARTICLE_UID } from '../../../constants/uids'
import { snippetAround } from '../utils/plain-text'
import type { DraftSummary } from '../../../types/article-drafts'

/** Shortest query, in characters, that the search accepts. */
export const SEARCH_MIN_LENGTH = 3
/** Longest query the search accepts, in UTF-16 code units (`String.length`); a longer one is a 400. */
export const SEARCH_MAX_LENGTH = 200
/** Number of results `search` returns when the caller gives no usable limit. */
export const SEARCH_DEFAULT_LIMIT = 10
/** Largest number of results `search` returns; a higher limit is clamped to it. */
export const SEARCH_MAX_LIMIT = 50

/** Parameters of the article search. */
export interface SearchOptions {
  /** Text to look for, matched case-insensitively as a substring. */
  query: string
  /** Restricts the search to one locale; all locales when omitted. */
  locale?: string
  /** Also search the description and the body, not only the title. */
  content?: boolean
  /**
   * Results to return, between 1 and `SEARCH_MAX_LIMIT`.
   *
   * @defaultValue `SEARCH_DEFAULT_LIMIT`
   */
  limit?: number
}

/** The field of an article where a search query matched. */
export type SearchMatch = 'title' | 'description' | 'content'

/**
 * The time of a date as `new Date(value)` reads it, whatever the value is: `null` is the epoch and
 * `undefined` is no date (`NaN`), so a draft is never later than a version with no `updatedAt`
 * property, and is later than one whose `updatedAt` is `null`. Built with `Reflect.construct`
 * because the type of the constructor does not take what the Document Service may answer.
 */
const timeOf = (value: Date | string | null | undefined): number =>
  Reflect.apply(Date.prototype.getTime, Reflect.construct(Date, [value]), [])

const versionKey = (row: { documentId: string; locale?: string | null }) =>
  `${row.documentId}:${row.locale ?? ''}`

export default factories.createCoreService(ARTICLE_UID, ({ strapi }) => ({
  /**
   * Published articles whose title — and, with `content`, description or body
   * — contains `query`, newest first, each with the field it matched in and a
   * plain-text snippet around the match.
   */
  async search({ query, content = false, limit = SEARCH_DEFAULT_LIMIT, ...scope }: SearchOptions) {
    const term = query.trim()
    const fields: SearchMatch[] = content ? ['title', 'description', 'content'] : ['title']
    const column = (field: SearchMatch) => (field === 'content' ? 'plainText' : field)

    const rows = await strapi.documents(ARTICLE_UID).findMany({
      // `locale`, when the caller gave one.
      ...scope,
      status: 'published',
      fields: ['slug', 'title', 'description', 'plainText', 'publishedAt', 'locale'],
      populate: { category: { fields: ['slug', 'name'] } },
      filters: { $or: fields.map((field) => ({ [column(field)]: { $containsi: term } })) },
      sort: 'publishedAt:desc',
      limit: Math.min(Math.max(1, limit), SEARCH_MAX_LIMIT),
    })

    // `$containsi` is a LIKE without escaping, so `%` and `_` in the query act as
    // wildcards: rows that only matched through them are dropped here.
    return rows.flatMap((row) => {
      for (const field of fields) {
        const snippet = snippetAround(row[column(field)] ?? '', term)
        if (snippet === null) continue
        return [
          {
            documentId: row.documentId,
            slug: row.slug,
            title: row.title,
            description: row.description,
            publishedAt: row.publishedAt,
            locale: row.locale,
            category: row.category ? { slug: row.category.slug, name: row.category.name } : null,
            matchedIn: field,
            snippet,
          },
        ]
      }
      return []
    })
  },

  /**
   * Drafts with something to review, per document and locale, last edited
   * first: never published, or edited after publishing (draft `updatedAt`
   * later than the published one, as the admin's "Modified" status). Drafts
   * identical to their published version are left out. Called from a
   * content API route, so the Document Service only serves drafts to editors
   * (src/utils/drafts-access.ts).
   */
  async drafts({ locale }: { locale?: string } = {}): Promise<DraftSummary[]> {
    const drafts = await strapi.documents(ARTICLE_UID).findMany({
      status: 'draft',
      locale: locale ?? '*',
      fields: ['title', 'slug', 'locale', 'updatedAt'],
      populate: { category: { fields: ['name', 'slug'] }, author: { fields: ['name'] } },
      sort: 'updatedAt:desc',
    })
    if (drafts.length === 0) return []

    const published = await strapi.documents(ARTICLE_UID).findMany({
      status: 'published',
      locale: locale ?? '*',
      fields: ['locale', 'updatedAt', 'publishedAt'],
      filters: { documentId: { $in: [...new Set(drafts.map((draft) => draft.documentId))] } },
    })
    const publishedByKey = new Map(published.map((row) => [versionKey(row), row]))

    return drafts.flatMap((draft): DraftSummary[] => {
      const version = publishedByKey.get(versionKey(draft))
      const modified = version && timeOf(draft.updatedAt) > timeOf(version.updatedAt)
      if (version && !modified) return []
      return [
        {
          documentId: draft.documentId,
          title: draft.title,
          slug: draft.slug,
          locale: draft.locale,
          updatedAt: draft.updatedAt,
          publishedAt: version?.publishedAt ?? null,
          state: version ? 'modified' : 'never-published',
          category: draft.category
            ? { name: draft.category.name, slug: draft.category.slug }
            : null,
          author: draft.author ? { name: draft.author.name } : null,
        },
      ]
    })
  },
}))
