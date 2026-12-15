import type { Core } from '@strapi/strapi'
import { ARTICLE_UID } from '../../../constants/uids'
import { callMethod, memberOf } from '../../../utils/shape'
import { assertReferencesValid } from './citations'

/**
 * Checks, before an article create or update is written, its references and
 * that every `[@key]` in its body has one. `references` is shared by every locale while
 * `blocks` is not, so changing the references is checked against the draft
 * body of each locale, and changing one locale's body against the stored
 * references.
 */
export async function checkArticleCitations(
  strapi: Core.Strapi,
  params: { documentId?: string; locale?: string; data?: Record<string, unknown> }
): Promise<void> {
  const data = params.data
  if (!data || !('blocks' in data || 'references' in data)) return

  const stored: unknown[] = params.documentId
    ? await strapi.db.query(ARTICLE_UID).findMany({
        select: ['locale'],
        where: { documentId: params.documentId, publishedAt: null },
        populate: { blocks: true, references: true },
      })
    : []
  const rows = stored.map((row) => ({
    locale: memberOf(row, 'locale', ARTICLE_UID),
    blocks: memberOf(row, 'blocks', ARTICLE_UID),
    references: memberOf(row, 'references', ARTICLE_UID),
  }))

  const locale: unknown =
    params.locale ??
    (await callMethod(
      strapi.plugin('i18n').service('locales'),
      'getDefaultLocale',
      "the i18n plugin's locales"
    ))
  const current = rows.find((row) => row.locale === locale)

  const references =
    'references' in data ? data.references : (current?.references ?? rows[0]?.references)
  const blocksByLocale = ['blocks' in data ? data.blocks : current?.blocks]
  if ('references' in data) {
    for (const row of rows) if (row.locale !== locale) blocksByLocale.push(row.blocks)
  }

  assertReferencesValid(blocksByLocale, references)
}
