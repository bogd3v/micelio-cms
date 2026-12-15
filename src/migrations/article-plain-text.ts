import type { Core } from '@strapi/strapi'
import { blocksToPlainText } from '../api/article/utils/plain-text'
import { fieldOf } from './stored-value'

const ARTICLE_UID = 'api::article.article'
const BATCH_SIZE = 50

/**
 * Fills `plainText` for article rows saved before the field existed. It
 * writes each row directly (draft and published, every locale), so nothing
 * gets republished. Idempotent: rows that already have a value are skipped.
 */
export async function backfillArticlePlainText(strapi: Core.Strapi): Promise<number> {
  const articles = strapi.db.query(ARTICLE_UID)
  let filled = 0

  for (;;) {
    const rows: unknown[] = await articles.findMany({
      select: ['id'],
      where: { plainText: { $null: true } },
      populate: { blocks: true },
      orderBy: { id: 'asc' },
      limit: BATCH_SIZE,
    })
    if (rows.length === 0) return filled

    for (const row of rows) {
      const blocks = fieldOf(row, 'blocks', ARTICLE_UID)
      await articles.update({
        where: { id: fieldOf(row, 'id', ARTICLE_UID) },
        data: { plainText: blocksToPlainText(blocks) },
      })
    }
    filled += rows.length
  }
}
