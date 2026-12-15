import type { Core } from '@strapi/strapi'
import { fieldOf } from './stored-value'

const SLIDER_UID = 'shared.slider'
const SLIDE_UID = 'shared.slide'
const BATCH_SIZE = 50

/**
 * Copies each slider's legacy `files` into `items`, one slide per image in
 * the same order, with no caption or credit. It writes the component rows
 * directly (drafts and published versions, articles and the about page), so
 * nothing gets republished. Idempotent: sliders that already have items are
 * skipped, and `files` is left as it was.
 */
export async function migrateSliderItems(strapi: Core.Strapi): Promise<number> {
  const sliders = strapi.db.query(SLIDER_UID)
  let migrated = 0
  let lastId: unknown = 0

  for (;;) {
    const rows: unknown[] = await sliders.findMany({
      select: ['id'],
      where: { id: { $gt: lastId } },
      populate: { files: { select: ['id'] }, items: { select: ['id'] } },
      orderBy: { id: 'asc' },
      limit: BATCH_SIZE,
    })
    const last = rows[rows.length - 1]
    if (!last) return migrated
    lastId = fieldOf(last, 'id', SLIDER_UID)

    for (const row of rows) {
      const items = fieldOf(row, 'items', SLIDER_UID)
      const files = fieldOf(row, 'files', SLIDER_UID)
      if (Array.isArray(items) && items.length > 0) continue
      if (!Array.isArray(files) || files.length === 0) continue

      const slides: unknown[] = []
      for (const file of files) {
        const data = { file: fieldOf(file, 'id', SLIDER_UID) }
        slides.push(await strapi.db.query(SLIDE_UID).create({ data }))
      }
      await sliders.update({
        where: { id: fieldOf(row, 'id', SLIDER_UID) },
        data: {
          items: slides.map((slide) => ({
            id: fieldOf(slide, 'id', SLIDE_UID),
            __pivot: { field: 'items', component_type: SLIDE_UID },
          })),
        },
      })
      migrated += 1
    }
  }
}
