import type { Core } from '@strapi/strapi'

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

interface Row {
  id: number
}

interface GalleryRow extends Row {
  images?: Row[] | null
  items?: Row[] | null
}

interface SliderRow extends Row {
  blockId?: string | null
  files?: Row[] | null
  items?: (Row & { file?: Row | null })[] | null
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
  let lastId = 0

  for (;;) {
    const rows = (await galleries.findMany({
      select: ['id'],
      where: { id: { $gt: lastId } },
      populate: { images: { select: ['id'] }, items: { select: ['id'] } },
      orderBy: { id: 'asc' },
      limit: BATCH_SIZE,
    })) as GalleryRow[]
    const last = rows[rows.length - 1]
    if (!last) return
    lastId = last.id

    for (const { id, images, items } of rows) {
      if (!images?.length) continue
      const keepsItems = Boolean(items?.length)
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
  const links = (await strapi.db
    .connection(table.name)
    .select('id', `${table.component} as component`)
    .where({ [table.type]: SLIDER_UID, [table.field]: zone })
    .orderBy('id')) as { id: number; component: number | string }[]
  let migrated = 0

  for (const link of links) {
    const slider = (await strapi.db.query(SLIDER_UID).findOne({
      where: { id: Number(link.component) },
      populate: {
        files: { select: ['id'] },
        items: { select: ['id'], populate: { file: { select: ['id'] } } },
      },
    })) as SliderRow | null
    // A link to a row that does not exist: Strapi returns no block for it, so there is none to move.
    if (!slider) continue

    await strapi.db.transaction(async ({ trx }) => {
      const items = slider.items ?? []
      const present = new Set(items.map((item) => item.file?.id))
      // `migrateSliderItems` copied `files` into `items` and kept them.
      const missing = (slider.files ?? []).filter((file) => !present.has(file.id))
      const slides = [...items, ...(await createSlides(strapi, missing))]
      const gallery = (await strapi.db.query(GALLERY_UID).create({
        data: { blockId: slider.blockId ?? null, variant: 'slider', items: pivots(slides) },
      })) as Row
      await trx(table.name)
        .where({ id: link.id })
        .update({ [table.component]: gallery.id, [table.type]: GALLERY_UID })
      // Removes the slider and its links; the rows of its items now belong to the gallery.
      await strapi.db.query(SLIDER_UID).delete({ where: { id: slider.id } })
    })
    migrated += 1
  }
  return migrated
}

/** One `shared.slide` per file, in order, with no caption or credit. */
async function createSlides(strapi: Core.Strapi, files: Row[]): Promise<Row[]> {
  const slides: Row[] = []
  for (const file of files) {
    slides.push((await strapi.db.query(SLIDE_UID).create({ data: { file: file.id } })) as Row)
  }
  return slides
}

/** The value that links component rows to the repeatable field `items`. */
function pivots(slides: Row[]): object[] {
  return slides.map(({ id }) => ({
    id,
    __pivot: { field: 'items', component_type: SLIDE_UID },
  }))
}

function zoneTableOf(strapi: Core.Strapi, uid: string, zone: string): ZoneTable {
  const { joinTable } = strapi.db.metadata.get(uid).attributes[zone] as unknown as {
    joinTable?: {
      name: string
      morphColumn: { idColumn: { name: string }; typeColumn: { name: string } }
      on?: Record<string, unknown>
    }
  }
  if (!joinTable) throw new Error(`[gallery] ${uid}.${zone} has no join table`)
  return {
    name: joinTable.name,
    component: joinTable.morphColumn.idColumn.name,
    type: joinTable.morphColumn.typeColumn.name,
    field: String(Object.keys(joinTable.on ?? { field: zone })[0]),
  }
}
