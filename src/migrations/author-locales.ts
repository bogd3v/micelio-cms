import type { Core } from '@strapi/strapi'
import { ARTICLE_UID, AUTHOR_UID } from '../constants/uids'
import {
  configuredLocales,
  createMissingAuthorLocales,
  type AuthorBase,
} from '../utils/author-locales'
import { isRecord } from '../utils/shape'
import { fieldOf, textOf } from './stored-value'

/** What `ensureAuthorLocales` changed in one run. */
export interface AuthorLocalesReport {
  /** Author localizations created. */
  created: number
  /** Article-to-author links moved to the author's row in the article's locale. */
  relinked: number
}

/**
 * Authors became localized (only `bio` differs per language). Makes sure
 * every author exists in every configured locale, then points every article
 * row (draft and published, every locale) at its author's row in the
 * article's own locale. The links are rewritten in the join table so the
 * articles' `updatedAt` stays as it was: touching it would make published
 * articles show as modified. Idempotent.
 */
export async function ensureAuthorLocales(strapi: Core.Strapi): Promise<AuthorLocalesReport> {
  const report: AuthorLocalesReport = { created: 0, relinked: 0 }
  const locales = await configuredLocales(strapi)
  if (locales.length === 0) return report

  const rows: unknown[] = await strapi.db.query(AUTHOR_UID).findMany({
    populate: ['avatar'],
    orderBy: { id: 'asc' },
  })
  // Keyed by the `documentId` as stored, a row without one included.
  const byDocument = new Map<unknown, [unknown, ...unknown[]]>()
  for (const row of rows) {
    const documentId = fieldOf(row, 'documentId', AUTHOR_UID)
    const group = byDocument.get(documentId)
    byDocument.set(documentId, group ? [...group, row] : [row])
  }

  for (const [documentId, localizations] of byDocument) {
    const existing = localizations
      .map((row) => fieldOf(row, 'locale', AUTHOR_UID))
      .filter((l): l is string => typeof l === 'string' && l !== '')
    report.created += await createMissingAuthorLocales(
      strapi,
      documentId,
      authorBaseOf(localizations[0]),
      existing,
      locales
    )
  }

  report.relinked = await relinkArticleAuthors(strapi)
  return report
}

/** What a localization copies from the row, as it is stored. */
function authorBaseOf(row: unknown): AuthorBase {
  const avatar = fieldOf(row, 'avatar', AUTHOR_UID)
  return {
    name: fieldOf(row, 'name', AUTHOR_UID),
    email: fieldOf(row, 'email', AUTHOR_UID),
    avatar: isRecord(avatar) ? { id: avatar.id } : null,
  }
}

/** Moves each article's author link to the same author document in the article's locale. */
async function relinkArticleAuthors(strapi: Core.Strapi): Promise<number> {
  const relation: unknown = strapi.db.metadata.get(ARTICLE_UID).attributes.author
  const joinTable = fieldOf(relation, 'joinTable', ARTICLE_UID)
  const link = textOf(fieldOf(joinTable, 'name', ARTICLE_UID))
  const columnOf = (key: string): string =>
    textOf(fieldOf(fieldOf(joinTable, key, ARTICLE_UID), 'name', ARTICLE_UID))
  const articles = strapi.db.metadata.get(ARTICLE_UID).tableName
  const authors = strapi.db.metadata.get(AUTHOR_UID).tableName
  const knex = strapi.db.connection
  const attribute: unknown = strapi.db.metadata.get(AUTHOR_UID).attributes.documentId
  const documentIdColumn = textOf(
    (isRecord(attribute) ? attribute.columnName : undefined) ?? 'document_id'
  )
  const articleColumn = columnOf('joinColumn')
  const authorColumn = columnOf('inverseJoinColumn')

  // Links whose author is in another locale than the article.
  const mismatched: unknown[] = await knex(link)
    .join(articles, `${articles}.id`, `${link}.${articleColumn}`)
    .join(authors, `${authors}.id`, `${link}.${authorColumn}`)
    .whereNotNull(`${articles}.locale`)
    .whereNotNull(`${authors}.locale`)
    .whereRaw('?? <> ??', [`${articles}.locale`, `${authors}.locale`])
    .select({
      linkId: `${link}.id`,
      documentId: `${authors}.${documentIdColumn}`,
      locale: `${articles}.locale`,
    })

  let relinked = 0
  for (const row of mismatched) {
    const documentId = fieldOf(row, 'documentId', link)
    const locale = fieldOf(row, 'locale', link)
    const target: unknown = await knex(authors)
      .where({ [documentIdColumn]: documentId, locale })
      .first('id')
    if (!target) continue
    await knex(link)
      .where({ id: fieldOf(row, 'linkId', link) })
      .update({ [authorColumn]: fieldOf(target, 'id', AUTHOR_UID) })
    relinked += 1
  }
  return relinked
}
