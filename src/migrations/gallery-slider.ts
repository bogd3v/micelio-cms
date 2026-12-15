import type { Core } from '@strapi/strapi'
import type { Knex } from 'knex'
import { isRecord, listOf } from '../utils/shape'
import { fieldOf, textOf } from './stored-value'

// Self-contained on purpose (`AGENTS.md`, "Where code goes"): the names are copied here so this
// migration keeps working when the code it migrated away from changes.

const GALLERY_UID = 'section.gallery'
const SLIDER_UID = 'shared.slider'
const SLIDE_UID = 'shared.slide'
/** The dynamic zones that hold a `shared.slider`. */
const SLIDER_ZONES = [
  { uid: 'api::article.article', zone: 'blocks' },
  { uid: 'api::about.about', zone: 'blocks' },
]
const BATCH_SIZE = 50

/** What a run of {@link migrateGallerySlider} did. */
export interface GallerySliderReport {
  /** Galleries whose `images` became `items`. */
  galleries: number
  /** Galleries that already had `items`: their `images`, which a frontend that reads items does not draw, were emptied. */
  emptied: number
  /** `shared.slider` entries that became a gallery of variant `slider`. */
  sliders: number
}

/** The columns of a dynamic zone's join table, read from Strapi's metadata. */
interface ZoneTable {
  name: string
  component: string
  type: string
  field: string
}

/**
 * Moves the two retired shapes of a gallery to `items` (#446): the `images` of every
 * `section.gallery` become items with no caption or credit, and every `shared.slider` of an article
 * or of the About page becomes a `section.gallery` of variant `slider` at the same position, with
 * the same `blockId` and items, plus a new item for each of its `files` that no item has.
 *
 * @remarks
 * It writes the component rows directly, so drafts, published versions and every locale are
 * reached (and the galleries of reusable blocks) and nothing gets republished. A gallery that has
 * items keeps them and only loses its `images`. One transaction per entry, so a boot that stops
 * halfway is safe to repeat. Idempotent: with no `images` and no slider left, a run changes nothing.
 * The component and the field stay in the schema for one release, so Strapi's schema sync keeps the
 * old values until this has read them.
 *
 * @returns What the run changed.
 */
export async function migrateGallerySlider(strapi: Core.Strapi): Promise<GallerySliderReport> {
  const report: GallerySliderReport = { galleries: 0, emptied: 0, sliders: 0 }
  await migrateGalleryImages(strapi, report)
  for (const { uid, zone } of SLIDER_ZONES) {
    report.sliders += await migrateSliders(strapi, uid, zone)
  }
  return report
}

async function migrateGalleryImages(
  strapi: Core.Strapi,
  report: GallerySliderReport
): Promise<void> {
  const galleries = strapi.db.query(GALLERY_UID)
  let lastId: unknown = 0

  for (;;) {
    const rows: unknown[] = await galleries.findMany({
      select: ['id'],
      where: { id: { $gt: lastId } },
      populate: { images: { select: ['id'] }, items: { select: ['id'] } },
      orderBy: { id: 'asc' },
      limit: BATCH_SIZE,
    })
    const last = rows[rows.length - 1]
    if (!last) return
    lastId = fieldOf(last, 'id', GALLERY_UID)

    for (const row of rows) {
      const images = fieldOf(row, 'images', GALLERY_UID)
      if (!Array.isArray(images) || images.length === 0) continue
      const items = fieldOf(row, 'items', GALLERY_UID)
      const keepsItems = Array.isArray(items) && items.length > 0
      const id = fieldOf(row, 'id', GALLERY_UID)
      await strapi.db.transaction(async () => {
        const data = keepsItems ? {} : { items: pivots(await createSlides(strapi, images)) }
        await galleries.update({ where: { id }, data: { ...data, images: [] } })
      })
      report[keepsItems ? 'emptied' : 'galleries'] += 1
    }
  }
}

/** Turns each `shared.slider` the dynamic zone links to into a gallery, at the link it had. */
async function migrateSliders(strapi: Core.Strapi, uid: string, zone: string): Promise<number> {
  const table = zoneTableOf(strapi, uid, zone)
  const links: unknown[] = await strapi.db
    .connection(table.name)
    .select('id', `${table.component} as component`)
    .where({ [table.type]: SLIDER_UID, [table.field]: zone })
    .orderBy('id')
  let migrated = 0

  for (const link of links) {
    const slider: unknown = await strapi.db.query(SLIDER_UID).findOne({
      where: { id: Number(fieldOf(link, 'component', table.name)) },
      populate: {
        files: { select: ['id'] },
        items: { select: ['id'], populate: { file: { select: ['id'] } } },
      },
    })
    // A link to a row that does not exist: Strapi returns no block for it, so there is none to move.
    if (!slider) continue

    await strapi.db.transaction(async ({ trx }: { trx: Knex.Transaction }) => {
      const items = listOf(fieldOf(slider, 'items', SLIDER_UID) ?? [], SLIDER_UID)
      const present = new Set(items.map(fileIdOf))
      // `migrateSliderItems` copied `files` into `items` and kept them.
      const files = listOf(fieldOf(slider, 'files', SLIDER_UID) ?? [], SLIDER_UID)
      const missing = files.filter((file) => !present.has(fieldOf(file, 'id', SLIDER_UID)))
      const slides = [...items, ...(await createSlides(strapi, missing))]
      const gallery: unknown = await strapi.db.query(GALLERY_UID).create({
        data: {
          blockId: fieldOf(slider, 'blockId', SLIDER_UID) ?? null,
          variant: 'slider',
          items: pivots(slides),
        },
      })
      await trx(table.name)
        .where({ id: fieldOf(link, 'id', table.name) })
        .update({
          [table.component]: fieldOf(gallery, 'id', GALLERY_UID),
          [table.type]: GALLERY_UID,
        })
      // Removes the slider and its links; the rows of its items now belong to the gallery.
      await strapi.db.query(SLIDER_UID).delete({ where: { id: fieldOf(slider, 'id', SLIDER_UID) } })
    })
    migrated += 1
  }
  return migrated
}

/** The id of the file a slide holds, or `undefined` when it holds none. */
function fileIdOf(slide: unknown): unknown {
  const file = fieldOf(slide, 'file', SLIDE_UID)
  return isRecord(file) ? file.id : undefined
}

/** One `shared.slide` per file, in order, with no caption or credit. */
async function createSlides(strapi: Core.Strapi, files: unknown[]): Promise<unknown[]> {
  const slides: unknown[] = []
  for (const file of files) {
    const data = { file: fieldOf(file, 'id', SLIDE_UID) }
    slides.push(await strapi.db.query(SLIDE_UID).create({ data }))
  }
  return slides
}

/** The value that links component rows to the repeatable field `items`. */
function pivots(slides: unknown[]): object[] {
  return slides.map((slide) => ({
    id: fieldOf(slide, 'id', SLIDE_UID),
    __pivot: { field: 'items', component_type: SLIDE_UID },
  }))
}

function zoneTableOf(strapi: Core.Strapi, uid: string, zone: string): ZoneTable {
  const attribute: unknown = strapi.db.metadata.get(uid).attributes[zone]
  const joinTable = fieldOf(attribute, 'joinTable', uid)
  if (!joinTable) throw new Error(`[gallery] ${uid}.${zone} has no join table`)
  const morph = fieldOf(joinTable, 'morphColumn', uid)
  const columnOf = (key: string): string => textOf(fieldOf(fieldOf(morph, key, uid), 'name', uid))
  return {
    name: textOf(fieldOf(joinTable, 'name', uid)),
    component: columnOf('idColumn'),
    type: columnOf('typeColumn'),
    field: String(Object.keys(fieldOf(joinTable, 'on', uid) ?? { field: zone })[0]),
  }
}
