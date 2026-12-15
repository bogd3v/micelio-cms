// Stores the retired shapes of a gallery (#446) as a release before `0.11` did: a `shared.slider`
// with its `items` and `files`, and a `section.gallery` with `images`. The Document Service now
// refuses both (`src/utils/retired-gallery.ts`), so a document is created with a placeholder block
// and the rows of each version (draft and published) are written directly, which is the shape the
// boot migration reads.

import { elementAt } from './elements'
import { rowsOf } from './typed-reads'

const SLIDER_UID = 'shared.slider'
const GALLERY_UID = 'section.gallery'
const SLIDE_UID = 'shared.slide'

/** An item as an earlier release stored it. */
interface StoredItem {
  file: number
  caption?: string
  credit?: Record<string, unknown>
}

/** The stored values of a retired `shared.slider`. */
export interface SliderValues {
  blockId?: string
  items?: StoredItem[]
  files?: number[]
}

interface ZoneTable {
  name: string
  entity: string
  component: string
  type: string
  order: string
}

function zoneTable(uid: string, zone: string): ZoneTable {
  const { joinTable } = strapi.db.metadata.get(uid).attributes[zone] as unknown as {
    joinTable: {
      name: string
      joinColumn: { name: string }
      morphColumn: { idColumn: { name: string }; typeColumn: { name: string } }
      orderBy: Record<string, unknown>
    }
  }
  return {
    name: joinTable.name,
    entity: joinTable.joinColumn.name,
    component: joinTable.morphColumn.idColumn.name,
    type: joinTable.morphColumn.typeColumn.name,
    order: elementAt(Object.keys(joinTable.orderBy), 0),
  }
}

/** The links of the zone of every version of a document, at `position`. */
async function linksAt(
  uid: string,
  zone: string,
  documentId: string,
  position: number
): Promise<{ id: number; component: number }[]> {
  const table = zoneTable(uid, zone)
  const versions = (await strapi.db.query(uid).findMany({
    select: ['id'],
    where: { documentId },
  })) as { id: number }[]
  const found: { id: number; component: number }[] = []
  for (const { id } of versions) {
    const links = (await strapi.db
      .connection(table.name)
      .select('id', `${table.component} as component`)
      .where({ [table.entity]: id, field: zone })
      .orderBy([
        { column: table.order, order: 'asc' },
        { column: 'id', order: 'asc' },
      ])) as { id: number; component: number | string }[]
    if (!links[position]) throw new Error(`No block ${position} in ${uid} ${id}`)
    found.push({ id: links[position].id, component: Number(links[position].component) })
  }
  if (found.length === 0) throw new Error(`No ${uid} ${documentId}`)
  return found
}

async function createItems(items: StoredItem[]): Promise<object[]> {
  const created: object[] = []
  for (const { credit, ...values } of items) {
    const data: Record<string, unknown> = { ...values }
    if (credit) {
      const { id } = await rowsOf<{ id: number }>('shared.image-credit').create({ data: credit })
      data.credit = {
        id,
        __pivot: { field: 'credit', component_type: 'shared.image-credit' },
      }
    }
    const { id } = await rowsOf<{ id: number }>(SLIDE_UID).create({ data })
    created.push({ id, __pivot: { field: 'items', component_type: SLIDE_UID } })
  }
  return created
}

/** Puts a `shared.slider` with `values` in place of the block at `position` of every version. */
export async function plantSlider(
  uid: string,
  documentId: string,
  position: number,
  values: SliderValues
): Promise<void> {
  const table = zoneTable(uid, 'blocks')
  for (const link of await linksAt(uid, 'blocks', documentId, position)) {
    const slider = await rowsOf<{ id: number }>(SLIDER_UID).create({
      data: {
        blockId: values.blockId ?? null,
        items: await createItems(values.items ?? []),
        files: values.files ?? [],
      },
    })
    await strapi.db
      .connection(table.name)
      .where({ id: link.id })
      .update({ [table.component]: slider.id, [table.type]: SLIDER_UID })
  }
}

/** Gives the `section.gallery` at `position` of every version the `images` an earlier release stored. */
export async function plantImages(
  uid: string,
  zone: string,
  documentId: string,
  position: number,
  images: number[]
): Promise<void> {
  for (const { component } of await linksAt(uid, zone, documentId, position)) {
    await strapi.db.query(GALLERY_UID).update({ where: { id: component }, data: { images } })
  }
}

/** What is left of the retired shapes: rows of `shared.slider`, links to it, and `images` files. */
export async function retiredGalleryRows(): Promise<{
  sliders: number
  links: number
  images: number
}> {
  let links = 0
  for (const uid of ['api::article.article', 'api::about.about']) {
    const table = zoneTable(uid, 'blocks')
    const rows = await strapi.db.connection(table.name).where({ [table.type]: SLIDER_UID })
    links += rows.length
  }
  const galleries = (await strapi.db
    .query(GALLERY_UID)
    .findMany({ populate: { images: true } })) as { images?: unknown[] }[]
  return {
    sliders: await strapi.db.query(SLIDER_UID).count({}),
    links,
    images: galleries.reduce((sum, { images }) => sum + (images?.length ?? 0), 0),
  }
}

/** Creates an image of the Media Library and returns its id. */
export async function createImage(name: string): Promise<number> {
  const file = await rowsOf<{ id: number }>('plugin::upload.file').create({
    data: {
      name,
      hash: name.replace(/\W/g, '_'),
      ext: '.png',
      mime: 'image/png',
      size: 1,
      url: `/uploads/${name}`,
      provider: 'local',
    },
  })
  return file.id
}
