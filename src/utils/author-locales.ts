/**
 * Authors are localized only for their `bio`: name, email and avatar are the
 * same in every language. Strapi connects an article's author in the article's
 * locale and fails when that localization does not exist, so every author must
 * exist in every configured locale.
 */

import type { Core } from '@strapi/strapi'
import { errors } from '@strapi/utils'
import { AUTHOR_UID } from '../constants/uids'
import { callMethod, listOf, optionalMember, propertyOf } from './shape'

/** The fields every localization of an author shares, copied as they are stored. */
export interface AuthorBase {
  name?: unknown
  email?: unknown
  avatar?: { id: unknown } | null
}

const LOCALES = "the i18n plugin's locales"

/**
 * Codes of the configured i18n locales, as the i18n plugin stores them.
 *
 * @throws `TypeError` when the plugin's service has no `find`, or does not answer with a list.
 * A locale that is `null` or `undefined` is refused as reading its `code` would be.
 */
export async function configuredLocales(strapi: Core.Strapi): Promise<unknown[]> {
  const locales = listOf(
    await callMethod(strapi.plugin('i18n').service('locales'), 'find', LOCALES),
    LOCALES
  )
  return locales.map((locale) => propertyOf(locale, 'code', LOCALES))
}

/** What a localization copies from a stored row of an author, as it is stored. */
function authorBaseOf(row: unknown): AuthorBase {
  return {
    name: propertyOf(row, 'name', AUTHOR_UID),
    email: propertyOf(row, 'email', AUTHOR_UID),
    avatar: { id: optionalMember(optionalMember(row, 'avatar'), 'id') },
  }
}

/**
 * Creates the localizations of an author document that are missing, copying
 * its shared fields and leaving `bio` empty. Returns how many were created.
 */
export async function createMissingAuthorLocales(
  strapi: Core.Strapi,
  documentId: unknown,
  base: AuthorBase,
  existing: readonly unknown[],
  locales: readonly unknown[]
): Promise<number> {
  let created = 0
  for (const locale of locales) {
    if (existing.includes(locale)) continue
    // Updating a locale the document does not have yet creates that localization.
    await callMethod(strapi.documents(AUTHOR_UID), 'update', AUTHOR_UID, {
      documentId,
      locale,
      data: {
        name: base.name ?? null,
        email: base.email ?? null,
        avatar: base.avatar?.id ?? null,
      },
    })
    created += 1
  }
  return created
}

/**
 * Creates the missing localizations of an author document from its row in
 * `locale`. Returns how many were created.
 */
async function localizeFrom(
  strapi: Core.Strapi,
  documentId: unknown,
  locale: unknown
): Promise<number> {
  const row: unknown = await strapi.db.query(AUTHOR_UID).findOne({
    where: { documentId, ...(locale ? { locale } : {}) },
    populate: ['avatar'],
  })
  if (!row) return 0
  return createMissingAuthorLocales(
    strapi,
    documentId,
    authorBaseOf(row),
    [propertyOf(row, 'locale', AUTHOR_UID)],
    await configuredLocales(strapi)
  )
}

/**
 * Creates the author localizations a locale lacks, for every author. Used
 * when a locale is added after the authors exist. Returns how many were created.
 */
export async function createAuthorsForLocale(strapi: Core.Strapi, code: string): Promise<number> {
  const rows: unknown[] = await strapi.db.query(AUTHOR_UID).findMany({
    populate: ['avatar'],
    orderBy: { id: 'asc' },
  })
  const byDocument = new Map<unknown, [unknown, ...unknown[]]>()
  for (const row of rows) {
    const documentId = propertyOf(row, 'documentId', AUTHOR_UID)
    const group = byDocument.get(documentId)
    byDocument.set(documentId, group ? [...group, row] : [row])
  }
  let created = 0
  for (const [documentId, localizations] of byDocument) {
    const existing = localizations
      .map((row) => propertyOf(row, 'locale', AUTHOR_UID))
      .filter(Boolean)
    created += await createMissingAuthorLocales(
      strapi,
      documentId,
      authorBaseOf(localizations[0]),
      existing,
      [code]
    )
  }
  return created
}

/**
 * Document Service middleware for authors. After `create` or `clone` the other
 * localizations are created too (`update` is a different action, so this does
 * not recurse). A delete must cover every language: removing one localization
 * would leave articles pointing at a row that is gone.
 */
export function registerAuthorLocalesMiddleware(strapi: Core.Strapi): void {
  strapi.documents.use(async (context, next) => {
    if (context.uid !== AUTHOR_UID) return next()

    if (context.action === 'delete') {
      const params = context.params as { locale?: string }
      const locale = params.locale
      // Without a locale Strapi deletes only the default one: cover every language.
      if (locale === undefined || locale === null) params.locale = '*'
      else if (locale !== '*') {
        const message = 'An author is deleted in every language at once'
        throw new errors.ValidationError(message, {
          errors: [{ path: ['locale'], message, name: 'ValidationError' }],
        })
      }
      return next()
    }

    const result = await next()
    // The extra localizations are written after the create commits: not atomic.
    const documentId = optionalMember(result, 'documentId')
    if (context.action === 'create') {
      if (documentId) await localizeFrom(strapi, documentId, optionalMember(result, 'locale'))
    } else if (context.action === 'clone') {
      if (documentId) {
        const first = optionalMember(optionalMember(result, 'entries'), '0')
        await localizeFrom(strapi, documentId, optionalMember(first, 'locale'))
      }
    }
    return result
  })
}
