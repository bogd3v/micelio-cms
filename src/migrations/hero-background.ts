import type { Core } from '@strapi/strapi'
import { isRecord } from '../utils/shape'
import { fieldOf } from './stored-value'

// Self-contained on purpose (`AGENTS.md`, "Where code goes"): the names are copied here so this
// migration keeps working when the code it migrated away from changes.

const HERO_UID = 'section.hero'
const BATCH_SIZE = 50

/**
 * Moves the `media` of every `full-bleed` hero that has no `background` to `background` (#460,
 * fourth pull request): from `micelio` `0.12` a `full-bleed` hero draws its `background`, and
 * `centered` and `split` keep drawing `media`.
 *
 * @remarks
 * It writes the component rows directly, so drafts, published versions, every locale and the heroes
 * of reusable blocks are reached and nothing gets republished. The file stays the same: only the
 * field that links it changes. A hero of another variant keeps its `media`, and a `full-bleed` hero
 * that already has a `background` keeps both. One transaction per hero, so a boot that stops
 * halfway is safe to repeat. Idempotent: a second run finds nothing to move.
 *
 * @returns How many heroes it moved.
 */
export async function migrateHeroBackground(strapi: Core.Strapi): Promise<number> {
  const heroes = strapi.db.query(HERO_UID)
  let lastId: unknown = 0
  let moved = 0

  for (;;) {
    const rows: unknown[] = await heroes.findMany({
      select: ['id'],
      where: { id: { $gt: lastId }, variant: 'full-bleed' },
      populate: { media: { select: ['id'] }, background: { select: ['id'] } },
      orderBy: { id: 'asc' },
      limit: BATCH_SIZE,
    })
    const last = rows[rows.length - 1]
    if (!last) return moved
    lastId = fieldOf(last, 'id', HERO_UID)

    for (const row of rows) {
      const media = fieldOf(row, 'media', HERO_UID)
      if (!isRecord(media) || isRecord(fieldOf(row, 'background', HERO_UID))) continue
      const id = fieldOf(row, 'id', HERO_UID)
      await strapi.db.transaction(async () => {
        await heroes.update({ where: { id }, data: { media: null, background: media.id } })
      })
      moved += 1
    }
  }
}
