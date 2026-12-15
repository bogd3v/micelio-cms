import type { Core } from '@strapi/strapi'
import { defaultSiteRelation } from '../utils/default-site'
import { storedDefaultLocale } from '../utils/i18n-locales'
import { callMethod, listOf, stringOf } from '../utils/shape'
import { fieldOf, textOf } from './stored-value'

const CATEGORY_UID = 'plugin::micelio.category'
const ARTICLE_UID = 'api::article.article'
const LOCALES_SERVICE = "the i18n plugin's locales service"

/** Locales the categories are translated into. Spanish is the blog's own language. */
const CATEGORY_LOCALES = ['es', 'en'] as const
/** A locale of `CATEGORY_LOCALES`. */
type CategoryLocale = (typeof CATEGORY_LOCALES)[number]

interface CategoryText {
  name: string
  description: string
}

/** A category the consolidation leaves in place, with its translations and the old slugs it absorbs. */
export interface CategoryTarget {
  slug: string
  featured: boolean
  order: number
  /** Localized fields, per locale. */
  text: Record<CategoryLocale, CategoryText>
  sources: string[]
}

/** What `consolidateCategories` changed in one run, by category slug unless noted. */
export interface ConsolidationReport {
  created: string[]
  updated: string[]
  /** `<slug>:<locale>` of every localization created or brought in sync. */
  localized: string[]
  merged: Record<string, string>
  removed: string[]
  uncategorized: number
  /** Article rows moved to the category of their own locale. */
  relinked: number
  untouched: string[]
}

/**
 * The five categories of the redesign (`docs/design/DESIGN.md` §3 in the
 * frontend), each with the legacy names or slugs it absorbs. Matching is
 * case-insensitive on the slug, falling back to the name for rows that never
 * had a slug.
 */
export const CATEGORY_TARGETS: CategoryTarget[] = [
  {
    slug: 'privacidad',
    featured: true,
    order: 1,
    text: {
      es: {
        name: 'Privacidad',
        description: 'Soberanía digital, autoalojamiento y herramientas para cuidar tus datos.',
      },
      en: {
        name: 'Privacy',
        description: 'Digital sovereignty, self-hosting and tools to take care of your data.',
      },
    },
    sources: ['privacy'],
  },
  {
    slug: 'diy',
    featured: true,
    order: 2,
    text: {
      es: {
        name: 'DIY · Hazlo tú mismo',
        description: 'Laboratorios locales, hardware y proyectos construidos en casa.',
      },
      en: {
        name: 'DIY · Do it yourself',
        description: 'Local labs, hardware and projects built at home.',
      },
    },
    sources: [],
  },
  {
    slug: 'ia',
    featured: false,
    order: 3,
    text: {
      es: {
        name: 'Inteligencia artificial',
        description:
          'Modelos de lenguaje, RAG y cómo conectarlos con tus propios datos, sin depender de nadie.',
      },
      en: {
        name: 'Artificial intelligence',
        description:
          'Language models, RAG and how to connect them to your own data, without depending on anyone.',
      },
    },
    sources: ['ia', 'rag'],
  },
  {
    slug: 'software',
    featured: false,
    order: 4,
    text: {
      es: {
        name: 'Desarrollo de software',
        description:
          'Arquitectura frontend, rendimiento, accesibilidad y el camino que recorre el código hasta producción.',
      },
      en: {
        name: 'Software development',
        description:
          'Frontend architecture, performance, accessibility and the path code travels to production.',
      },
    },
    sources: ['web-development', 'mobile', 'devops'],
  },
  {
    slug: 'linux',
    featured: false,
    order: 5,
    text: {
      es: {
        name: 'Linux y código abierto',
        description: 'Software libre como filosofía de transparencia y colaboración.',
      },
      en: {
        name: 'Linux and open source',
        description: 'Free software as a philosophy of transparency and collaboration.',
      },
    },
    sources: ['linux', 'foss'],
  },
]

/** Legacy categories that stop existing; their articles are left without a category. */
const REMOVED_CATEGORIES = ['tutorial']

/** A category row, each field as it is stored. */
interface CategoryRow {
  id: unknown
  documentId: unknown
  locale: unknown
  name: unknown
  slug: unknown
  description: unknown
  featured: unknown
  order: unknown
}

/** The Document Service calls this migration makes. What it passes as stored stays `unknown`. */
interface Documents {
  create(params: Record<string, unknown>): Promise<unknown>
  update(params: Record<string, unknown>): Promise<unknown>
  delete(params: Record<string, unknown>): Promise<unknown>
}

/** Every row (one per locale) of a category document. */
interface CategoryDocument {
  documentId: unknown
  /** The row in the default locale, or the first one: what matching looks at. */
  main: CategoryRow
  rows: CategoryRow[]
}

type CategoryFields = Pick<CategoryTarget, 'slug' | 'order'> & CategoryText

function fieldsOf(target: CategoryTarget, locale: CategoryLocale): CategoryFields {
  const { slug, order } = target
  return { slug, order, ...target.text[locale] }
}

function isInSync(row: CategoryRow, fields: CategoryFields): boolean {
  return Object.entries(fields).every(([field, value]) => Reflect.get(row, field) === value)
}

function keyOf(category: CategoryRow): string {
  return stringOf(category.slug || category.name || '', CATEGORY_UID)
    .trim()
    .toLowerCase()
}

/** Whether a category key is one of the redesign's or a legacy name one of them absorbs. */
function isTargetOrSource(key: string): boolean {
  return CATEGORY_TARGETS.some((target) => target.slug === key || target.sources.includes(key))
}

function labelOf(category: CategoryRow): string {
  return String(category.name || category.slug || category.id)
}

function isCategoryLocale(code: string): code is CategoryLocale {
  return (CATEGORY_LOCALES as readonly string[]).includes(code)
}

interface JoinTable {
  name: string
  articleColumn: string
  categoryColumn: string
}

function joinTableOf(strapi: Core.Strapi): JoinTable {
  const attribute: unknown = strapi.db.metadata.get(ARTICLE_UID).attributes.category
  const joinTable = fieldOf(attribute, 'joinTable', ARTICLE_UID)
  if (!joinTable) {
    throw new Error('consolidate-categories: article.category has no join table')
  }
  const nameOf = (value: unknown): string => textOf(fieldOf(value, 'name', ARTICLE_UID))
  return {
    name: nameOf(joinTable),
    articleColumn: nameOf(fieldOf(joinTable, 'joinColumn', ARTICLE_UID)),
    categoryColumn: nameOf(fieldOf(joinTable, 'inverseJoinColumn', ARTICLE_UID)),
  }
}

function categoryRowOf(row: unknown): CategoryRow {
  const read = (field: keyof CategoryRow): unknown => fieldOf(row, field, CATEGORY_UID)
  return {
    id: read('id'),
    documentId: read('documentId'),
    locale: read('locale'),
    name: read('name'),
    slug: read('slug'),
    description: read('description'),
    featured: read('featured'),
    order: read('order'),
  }
}

async function loadDocuments(strapi: Core.Strapi, defaultLocale: unknown) {
  const rows: unknown[] = await strapi.db.query(CATEGORY_UID).findMany({
    select: ['id', 'documentId', 'locale', 'name', 'slug', 'description', 'featured', 'order'],
    orderBy: { id: 'asc' },
  })

  const documents = new Map<unknown, CategoryDocument>()
  for (const row of rows.map(categoryRowOf)) {
    const document = documents.get(row.documentId)
    if (!document) {
      documents.set(row.documentId, { documentId: row.documentId, main: row, rows: [row] })
      continue
    }
    document.rows.push(row)
    if (row.locale === defaultLocale && document.main.locale !== defaultLocale) {
      document.main = row
    }
  }
  return [...documents.values()]
}

/**
 * Points every article row at the row of its category in the article's own
 * locale, when that localization exists. Categories were not localized before,
 * so English articles still point at the Spanish row.
 */
async function relinkByLocale(strapi: Core.Strapi, joinTable: JoinTable): Promise<number> {
  const knex = strapi.db.connection
  const articleTable = strapi.db.metadata.get(ARTICLE_UID).tableName
  const categoryTable = strapi.db.metadata.get(CATEGORY_UID).tableName

  const links: unknown[] = await knex(joinTable.name)
    .join(
      `${articleTable} as article`,
      `article.id`,
      `${joinTable.name}.${joinTable.articleColumn}`
    )
    .join(
      `${categoryTable} as category`,
      `category.id`,
      `${joinTable.name}.${joinTable.categoryColumn}`
    )
    .whereRaw('?? <> ??', ['article.locale', 'category.locale'])
    .select(
      `${joinTable.name}.id as linkId`,
      'article.locale as locale',
      'category.document_id as documentId'
    )

  let relinked = 0
  for (const link of links) {
    const documentId = fieldOf(link, 'documentId', joinTable.name)
    const locale = fieldOf(link, 'locale', joinTable.name)
    const target: unknown = await knex(categoryTable)
      .where({ document_id: documentId, locale })
      .first('id')
    if (!target) continue
    await knex(joinTable.name)
      .where({ id: fieldOf(link, 'linkId', joinTable.name) })
      .update({ [joinTable.categoryColumn]: fieldOf(target, 'id', CATEGORY_UID) })
    relinked += 1
  }
  return relinked
}

/**
 * On BogDev's instance (one that has any of its categories), brings the
 * categories to the five of the redesign, with their featured flag
 * (the former pillar) and order, translated into every configured locale among
 * `CATEGORY_LOCALES`. Idempotent: once the targets exist in sync and no legacy
 * rows remain, it changes nothing.
 * Articles are moved by rewriting the article → category join table, so the
 * draft and published rows of every locale move together and nothing gets
 * republished.
 */
export async function consolidateCategories(strapi: Core.Strapi): Promise<ConsolidationReport> {
  const report: ConsolidationReport = {
    created: [],
    updated: [],
    localized: [],
    merged: {},
    removed: [],
    uncategorized: 0,
    relinked: 0,
    untouched: [],
  }
  const categories: Documents = strapi.documents(CATEGORY_UID)
  const joinTable = joinTableOf(strapi)
  const knex = strapi.db.connection
  const localesService: unknown = strapi.plugin('i18n').service('locales')

  const defaultLocale = await storedDefaultLocale(strapi)
  // Spanish content goes in the default locale unless it is English itself.
  const mainLocale: CategoryLocale = defaultLocale === 'en' ? 'en' : 'es'
  const configured = await callMethod(localesService, 'find', LOCALES_SERVICE)
  const otherLocales = listOf(configured, LOCALES_SERVICE)
    .map((locale) => fieldOf(locale, 'code', LOCALES_SERVICE))
    .filter(
      (code): code is CategoryLocale =>
        typeof code === 'string' && isCategoryLocale(code) && code !== defaultLocale
    )

  const existing = await loadDocuments(strapi, defaultLocale)
  // BogDev's redesign, not Micelio's: only an instance that already has one of
  // these categories (or a legacy name they absorb) is consolidated. A new
  // instance keeps its own categories and never gets BogDev's (#74).
  if (!existing.some(({ main }) => isTargetOrSource(keyOf(main)))) return report
  const claimed = new Set<unknown>()

  for (const target of CATEGORY_TARGETS) {
    const matches = existing.filter(
      ({ main }) => keyOf(main) === target.slug || target.sources.includes(keyOf(main))
    )
    const keeper =
      matches.find(({ main }) => main.slug === target.slug) ??
      matches.find(({ main }) => keyOf(main) === target.slug) ??
      matches[0]

    let documentId: unknown
    let keeperId: unknown
    // `featured` is set when the document is created or consolidated for the first time (its
    // `order` is still empty); after that it is the editor's. Existing documents got the flag
    // of their former `pillar` from the boot migration `category-pillar-to-featured`.
    const mainFields = {
      ...fieldsOf(target, mainLocale),
      ...(target.featured && (!keeper || keeper.main.order === null) ? { featured: true } : {}),
    }
    if (keeper) {
      documentId = keeper.documentId
      keeperId = keeper.main.id
      if (!isInSync(keeper.main, mainFields)) {
        await categories.update({ documentId, locale: defaultLocale, data: mainFields })
        report.updated.push(target.slug)
      }
    } else {
      // Category belongs to a site, and a boot step has no request to take it from.
      const site = await defaultSiteRelation(strapi)
      const created: unknown = await categories.create({
        locale: defaultLocale,
        data: { ...mainFields, site },
      })
      documentId = fieldOf(created, 'documentId', CATEGORY_UID)
      keeperId = fieldOf(created, 'id', CATEGORY_UID)
      report.created.push(target.slug)
    }

    for (const locale of otherLocales) {
      const fields = fieldsOf(target, locale)
      const row = keeper?.rows.find((entry) => entry.locale === locale)
      if (row && isInSync(row, fields)) continue
      // Updating a locale the document does not have yet creates that localization.
      await categories.update({ documentId, locale, data: fields })
      report.localized.push(`${target.slug}:${locale}`)
    }

    for (const match of matches) {
      claimed.add(match.documentId)
      if (match.documentId === documentId) continue
      await knex(joinTable.name)
        .whereIn(
          joinTable.categoryColumn,
          match.rows.map((row) => Number(row.id))
        )
        .update({ [joinTable.categoryColumn]: keeperId })
      await categories.delete({ documentId: match.documentId, locale: '*' })
      report.merged[labelOf(match.main)] = target.slug
    }
  }

  for (const document of existing) {
    if (claimed.has(document.documentId)) continue
    if (REMOVED_CATEGORIES.includes(keyOf(document.main))) {
      report.uncategorized += Number(
        await knex(joinTable.name)
          .whereIn(
            joinTable.categoryColumn,
            document.rows.map((row) => Number(row.id))
          )
          .del()
      )
      await categories.delete({ documentId: document.documentId, locale: '*' })
      report.removed.push(labelOf(document.main))
    } else {
      report.untouched.push(labelOf(document.main))
    }
  }

  report.relinked = await relinkByLocale(strapi, joinTable)

  return report
}

/** Whether the run created, updated, localized, merged, removed or relinked anything. */
export function hasChanges(report: ConsolidationReport): boolean {
  return (
    report.created.length > 0 ||
    report.updated.length > 0 ||
    report.localized.length > 0 ||
    Object.keys(report.merged).length > 0 ||
    report.removed.length > 0 ||
    report.relinked > 0
  )
}
