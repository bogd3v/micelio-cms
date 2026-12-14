import { describe, it, expect, beforeAll, afterAll } from '@jest/globals'
import { REUSABLE_BLOCK_UID } from '@micelio/strapi-plugin-core/strapi-server'
import { setupStrapi, cleanupStrapi } from './strapi'
import { defaultSiteRelation } from '../src/utils/default-site'
import { migrateGallerySlider } from '../src/migrations/gallery-slider'
import { migrateSliderItems } from '../src/migrations/slider-items'
import {
  createImage,
  plantImages,
  plantSlider,
  retiredGalleryRows,
} from './helpers/retired-gallery'
import { elementAt } from './helpers/elements'

// The boot migration of #446, fourth pull request: the `images` of every gallery become `items`,
// and every `shared.slider` becomes a gallery of variant `slider` in place, drafts and published.

const ARTICLE_UID = 'api::article.article'
const ABOUT_UID = 'api::about.about'
const PAGE_UID = 'api::page.page'
const NOTHING = { galleries: 0, emptied: 0, sliders: 0 }
const VERSIONS = ['draft', 'published'] as const

type Data = Record<string, unknown>

interface Block {
  __component: string
  blockId?: string | null
  variant?: string
  title?: string | null
  images?: { url: string }[] | null
  items?: { file: { url: string }; caption?: string | null; credit?: Data | null }[]
}

const documents = (uid: string) =>
  strapi.documents(uid as typeof ARTICLE_UID) as unknown as {
    create(params: Data): Promise<{ documentId: string }>
    findOne(params: Data): Promise<Record<string, Block[]> | null>
  }

const GALLERY_READ = {
  on: {
    'shared.rich-text': true,
    'shared.slider': true,
    'section.gallery': {
      populate: { images: true, items: { populate: { file: true, credit: true } } },
    },
  },
}

const blocksOf = async (uid: string, zone: string, documentId: string, status?: string) =>
  (await documents(uid).findOne({ documentId, status, populate: { [zone]: GALLERY_READ } }))?.[
    zone
  ] ?? []

const text = (body: string) => ({ __component: 'shared.rich-text', body })
const credit = { kind: 'photo', author: 'Example Photographer', license: 'own-work' }
const url = (name: string) => `/uploads/${name}.png`

/** The url, caption and credit author of each item. */
const itemsOf = (block: Block) =>
  block.items?.map((item) => [
    item.file.url,
    item.caption ?? null,
    (item.credit?.author as string | undefined) ?? null,
  ])

describe('the gallery boot migration', () => {
  let a: number
  let b: number
  let c: number

  /** A published page whose only section is a gallery with `items`, then with `images` planted. */
  const pageWithImages = async (slug: string, images: number[], items: Data[] = []) => {
    const { documentId } = await documents(PAGE_UID).create({
      data: {
        title: slug,
        slug,
        site: await defaultSiteRelation(strapi),
        sections: [
          { __component: 'section.gallery', variant: 'masonry', title: 'Kept title', items },
        ],
      },
    })
    await plantImages(PAGE_UID, 'sections', documentId, 0, images)
    return documentId
  }

  const articleWithSlider = async (
    slug: string,
    slider: Parameters<typeof plantSlider>[3]
  ): Promise<string> => {
    const { documentId } = await documents(ARTICLE_UID).create({
      status: 'published',
      data: { title: slug, slug, blocks: [text('Before'), text('placeholder'), text('After')] },
    })
    await plantSlider(ARTICLE_UID, documentId, 1, slider)
    return documentId
  }

  beforeAll(async () => {
    await setupStrapi()
    a = await createImage('a.png')
    b = await createImage('b.png')
    c = await createImage('c.png')
  })

  afterAll(async () => {
    await cleanupStrapi()
  })

  it('turns gallery.images into items with an empty caption and credit', async () => {
    const page = await pageWithImages('gallery-images', [c, a, b])
    const reusable = await documents(REUSABLE_BLOCK_UID).create({
      data: {
        name: 'Reusable gallery',
        site: await defaultSiteRelation(strapi),
        blocks: [{ __component: 'section.gallery', title: 'Shared', items: [] }],
      },
    })
    await plantImages(REUSABLE_BLOCK_UID, 'blocks', reusable.documentId, 0, [b])

    expect(await migrateGallerySlider(strapi)).toEqual({ ...NOTHING, galleries: 2 })

    const section = elementAt(await blocksOf(PAGE_UID, 'sections', page), 0)
    expect(section).toMatchObject({ variant: 'masonry', title: 'Kept title' })
    expect(itemsOf(section)).toEqual([
      [url('c'), null, null],
      [url('a'), null, null],
      [url('b'), null, null],
    ])
    expect(section.images ?? []).toEqual([])
    const shared = elementAt(await blocksOf(REUSABLE_BLOCK_UID, 'blocks', reusable.documentId), 0)
    expect(itemsOf(shared)).toEqual([[url('b'), null, null]])
  })

  it('turns each slider into a gallery of variant slider at the same zone and position, merging items and files', async () => {
    const slider = {
      blockId: 'block-slider',
      items: [{ file: b, caption: 'Second file first', credit }],
      files: [a, c],
    }
    const article = await articleWithSlider('slider-article', slider)
    // The About page has no drafts.
    const about = await documents(ABOUT_UID).create({
      data: { title: 'About', blocks: [text('placeholder'), text('After')] },
    })
    await plantSlider(ABOUT_UID, about.documentId, 0, slider)

    expect(await migrateGallerySlider(strapi)).toEqual({ ...NOTHING, sliders: 3 })

    const gallery = [
      [url('b'), 'Second file first', credit.author],
      [url('a'), null, null],
      [url('c'), null, null],
    ]
    for (const status of VERSIONS) {
      const blocks = await blocksOf(ARTICLE_UID, 'blocks', article, status)
      expect(blocks).toMatchObject([
        text('Before'),
        { __component: 'section.gallery', variant: 'slider', blockId: 'block-slider' },
        text('After'),
      ])
      expect(itemsOf(elementAt(blocks, 1))).toEqual(gallery)
    }
    const blocks = await blocksOf(ABOUT_UID, 'blocks', about.documentId)
    expect(blocks).toMatchObject([
      { __component: 'section.gallery', variant: 'slider', blockId: 'block-slider' },
      text('After'),
    ])
    expect(itemsOf(elementAt(blocks, 0))).toEqual(gallery)
  })

  it('does not repeat a file that is in both items and files', async () => {
    const mixed = await articleWithSlider('slider-mixed', {
      items: [{ file: a, caption: 'Captioned' }],
      files: [b, a],
    })
    // What `migrateSliderItems` leaves: `files` copied into `items` and kept.
    const legacy = await articleWithSlider('slider-legacy', { files: [c, a] })
    await migrateSliderItems(strapi)

    await migrateGallerySlider(strapi)

    for (const status of VERSIONS) {
      expect(itemsOf(elementAt(await blocksOf(ARTICLE_UID, 'blocks', mixed, status), 1))).toEqual([
        [url('a'), 'Captioned', null],
        [url('b'), null, null],
      ])
      expect(itemsOf(elementAt(await blocksOf(ARTICLE_UID, 'blocks', legacy, status), 1))).toEqual([
        [url('c'), null, null],
        [url('a'), null, null],
      ])
    }
  })

  it('leaves no shared.slider row and no file on gallery.images', async () => {
    await articleWithSlider('slider-gone', { items: [{ file: a }], files: [b] })
    await pageWithImages('images-gone', [a, b])
    expect(await retiredGalleryRows()).toEqual({ sliders: 2, links: 2, images: 2 })

    await migrateGallerySlider(strapi)

    expect(await retiredGalleryRows()).toEqual({ sliders: 0, links: 0, images: 0 })
  })

  it('keeps the items of a gallery that already has them', async () => {
    const page = await pageWithImages('gallery-both', [a, b], [{ file: c, caption: 'Own', credit }])

    expect(await migrateGallerySlider(strapi)).toEqual({ ...NOTHING, emptied: 1 })

    const section = elementAt(await blocksOf(PAGE_UID, 'sections', page), 0)
    expect(itemsOf(section)).toEqual([[url('c'), 'Own', credit.author]])
    expect(section.images ?? []).toEqual([])
  })

  it('a second run changes nothing', async () => {
    await articleWithSlider('slider-twice', { items: [{ file: a }], files: [a, b] })
    await pageWithImages('images-twice', [c])
    expect(await migrateGallerySlider(strapi)).toEqual({ galleries: 1, emptied: 0, sliders: 2 })
    const stored = async () => ({
      galleries: await strapi.db.query('section.gallery').findMany({
        populate: { images: true, items: { populate: { file: true, credit: true } } },
        orderBy: { id: 'asc' },
      }),
      slides: await strapi.db.query('shared.slide').count({}),
      links: await strapi.db.connection(strapi.db.metadata.get(ARTICLE_UID).tableName + '_cmps'),
    })
    const before = await stored()

    expect(await migrateGallerySlider(strapi)).toEqual(NOTHING)

    expect(await stored()).toEqual(before)
  })
})
