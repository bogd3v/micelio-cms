import { describe, it, expect, beforeAll, afterAll } from '@jest/globals'
import request from 'supertest'
import { setupStrapi, cleanupStrapi } from './strapi'
import { setPublicPermissions } from './helpers/permissions'
import { migrateSliderItems } from '../src/migrations/slider-items'
import { plantSlider } from './helpers/retired-gallery'
import { defaultSiteRelation } from '../src/utils/default-site'
import type { Modules } from '@strapi/strapi'
import { elementAt } from './helpers/elements'
import { adminComponents, rowsOf, type Answer } from './helpers/typed-reads'

const ARTICLE_UID = 'api::article.article'
const ABOUT_UID = 'api::about.about'
const PAGE_UID = 'api::page.page'

type ArticleInput = Modules.Documents.Params.Data.Input<typeof ARTICLE_UID>
type CreditInput = NonNullable<ArticleInput['coverCredit']>

interface ApiFile {
  url: string
}
interface ApiSlider {
  items: { file: ApiFile; caption?: string | null; credit?: unknown }[]
  files: ApiFile[]
}
interface ApiArticle {
  cover: ApiFile
  coverCredit: unknown
  blocks: [{ caption: string; credit: unknown; file: ApiFile }, ApiSlider]
}

const ccBySa: CreditInput = {
  kind: 'photo',
  author: 'Danielfjio',
  authorUrl: 'https://commons.wikimedia.org/wiki/User:Danielfjio',
  source: 'Wikimedia Commons',
  sourceUrl: 'https://commons.wikimedia.org/wiki/File:Paisaje_Sumapaz,_Colombia.jpg',
  license: 'cc-by-sa-4.0',
  modifications: 'recortada',
}

const ownWork: CreditInput = {
  kind: 'illustration',
  author: 'Alejandro Ramírez',
  source: 'BogDev',
  license: 'own-work',
}

async function createImage(name: string): Promise<{ id: number }> {
  return rowsOf<{ id: number }>('plugin::upload.file').create({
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
}

/** A save refuses `shared.slider` since #446: a test stores one in place of this block. */
const PLACEHOLDER = { __component: 'shared.rich-text' as const, body: 'placeholder' }

describe('Image captions and credits', () => {
  const create = (data: ArticleInput) => strapi.documents(ARTICLE_UID).create({ data })
  let images: [{ id: number }, { id: number }, { id: number }]

  beforeAll(async () => {
    await setupStrapi()
    await setPublicPermissions('article', ['find', 'findOne'])
    images = await Promise.all([
      createImage('sumapaz.png'),
      createImage('frailejon.png'),
      createImage('laguna.png'),
    ])
  })

  afterAll(async () => {
    await cleanupStrapi()
  })

  it('returns caption and credit per image through the public API', async () => {
    const draft = await create({
      title: 'Figures',
      slug: 'figures',
      cover: images[0].id,
      coverCredit: ccBySa,
      blocks: [
        {
          __component: 'shared.media',
          file: images[0].id,
          caption: 'Una laguna del Páramo de Sumapaz.',
          credit: ccBySa,
        },
        {
          __component: 'section.gallery',
          variant: 'slider',
          items: [
            { file: images[1].id, caption: 'Frailejón', credit: ownWork },
            { file: images[2].id, caption: 'Laguna', credit: ccBySa },
          ],
        },
      ],
    })
    await strapi.documents(ARTICLE_UID).publish({ documentId: draft.documentId })

    const res: Answer<{ data: ApiArticle[] }> = await request(strapi.server.httpServer)
      .get('/api/articles')
      .query({
        filters: { slug: { $eq: 'figures' } },
        populate: {
          cover: true,
          coverCredit: true,
          blocks: {
            on: {
              'shared.media': { populate: { file: true, credit: true } },
              'section.gallery': {
                populate: { items: { populate: { file: true, credit: true } } },
              },
            },
          },
        },
      })
      .expect(200)

    const article = elementAt(res.body.data, 0)
    expect(article.cover.url).toBe('/uploads/sumapaz.png')
    expect(article.coverCredit).toMatchObject(ccBySa)

    const [media, slider] = article.blocks
    expect(media.caption).toBe('Una laguna del Páramo de Sumapaz.')
    expect(media.credit).toMatchObject(ccBySa)
    expect(media.file.url).toBe('/uploads/sumapaz.png')

    expect(slider.items.map((item) => item.file.url)).toEqual([
      '/uploads/frailejon.png',
      '/uploads/laguna.png',
    ])
    expect(slider.items.map((item) => item.caption)).toEqual(['Frailejón', 'Laguna'])
    expect(elementAt(slider.items, 0).credit).toMatchObject(ownWork)
    expect(elementAt(slider.items, 1).credit).toMatchObject(ccBySa)
  })

  it('rejects an attribution license without author or source link', async () => {
    await expect(
      create({ title: 'No author', coverCredit: { ...ccBySa, author: '' } })
    ).rejects.toThrow(/cc-by-sa-4.0 needs author \(coverCredit\)/)

    await expect(
      create({
        title: 'No source',
        blocks: [
          {
            __component: 'shared.slider',
            // @ts-expect-error: null, as a client clearing the field sends it
            items: [{ file: images[1].id, credit: { ...ccBySa, sourceUrl: null } }],
          },
        ],
      })
    ).rejects.toThrow(/needs sourceUrl \(blocks\.0\.items\.0\.credit\)/)
  })

  // A `section.gallery` takes `items` of `shared.slide`, each with its credit (#446).
  it('refuses a gallery item whose credit breaks its license terms', async () => {
    const galleryWith = (credit: CreditInput) => ({
      __component: 'section.gallery' as const,
      variant: 'grid' as const,
      items: [
        { file: images[1].id, credit: ownWork },
        { file: images[2].id, credit },
      ],
    })

    await expect(
      create({ title: 'Gallery without author', blocks: [galleryWith({ ...ccBySa, author: ' ' })] })
    ).rejects.toThrow(/cc-by-sa-4.0 needs author \(blocks\.0\.items\.1\.credit\)/)

    await expect(
      strapi.documents(ABOUT_UID).create({
        data: {
          title: 'Acerca de',
          blocks: [galleryWith({ ...ccBySa, sourceUrl: 'commons.wikimedia.org' })],
        },
      })
    ).rejects.toThrow(/sourceUrl .* must be an http\(s\) URL \(blocks\.0\.items\.1\.credit\)/)

    await expect(
      create({ title: 'Gallery with credits', blocks: [galleryWith(ccBySa)] })
    ).resolves.toBeTruthy()
  })

  it('refuses a gallery item of a page whose credit breaks its license terms', async () => {
    const page = async (credit: CreditInput) =>
      strapi.documents(PAGE_UID).create({
        data: {
          title: 'Gallery page',
          slug: `gallery-page-${credit.author ? 'with' : 'without'}-author`,
          site: await defaultSiteRelation(strapi),
          sections: [
            {
              __component: 'section.gallery' as const,
              variant: 'masonry' as const,
              items: [{ file: images[1].id, caption: 'Laguna', credit }],
            },
          ],
        },
      })

    await expect(page({ ...ccBySa, author: '' })).rejects.toThrow(
      /cc-by-sa-4.0 needs author \(sections\.0\.items\.0\.credit\)/
    )
    await expect(page(ccBySa)).resolves.toBeTruthy()
  })

  it('rejects a malformed URL', async () => {
    await expect(
      create({
        title: 'Bad URL',
        blocks: [
          {
            __component: 'shared.media',
            file: images[0].id,
            credit: { ...ccBySa, authorUrl: 'commons.wikimedia.org/wiki/User:Danielfjio' },
          },
        ],
      })
    ).rejects.toThrow(/authorUrl .* must be an http\(s\) URL \(blocks\.0\.credit\)/)
  })

  it('accepts own work without links, and blocks without caption or credit', async () => {
    await expect(
      create({
        title: 'Plain figures',
        coverCredit: { kind: 'illustration', license: 'own-work' },
        blocks: [
          { __component: 'shared.media', file: images[0].id },
          { __component: 'section.gallery', variant: 'slider', items: [{ file: images[1].id }] },
        ],
      })
    ).resolves.toBeTruthy()
  })

  it('copies legacy slider files into items once, in order, keeping files', async () => {
    const draft = await create({
      title: 'Legacy slider',
      blocks: [PLACEHOLDER],
    })
    await plantSlider(ARTICLE_UID, draft.documentId, 0, {
      files: [images[2].id, images[0].id, images[1].id],
    })

    expect(await migrateSliderItems(strapi)).toBeGreaterThanOrEqual(1)
    expect(await migrateSliderItems(strapi)).toBe(0)

    const found = await strapi.documents(ARTICLE_UID).findOne({
      documentId: draft.documentId,
      populate: {
        blocks: {
          on: {
            'shared.slider': { populate: { files: true, items: { populate: ['file', 'credit'] } } },
          },
        },
      },
    })
    const slider = elementAt((found?.blocks ?? []) as unknown as ApiSlider[], 0)
    const expected = ['/uploads/laguna.png', '/uploads/sumapaz.png', '/uploads/frailejon.png']
    expect(slider.items.map((item) => item.file.url)).toEqual(expected)
    expect(slider.items.map((item) => item.caption ?? null)).toEqual([null, null, null])
    expect(slider.items.map((item) => item.credit ?? null)).toEqual([null, null, null])
    expect(slider.files.map((file) => file.url)).toEqual(expected)
  })

  it('leaves sliders that already have items alone', async () => {
    const draft = await create({
      title: 'Both fields',
      blocks: [PLACEHOLDER],
    })
    await plantSlider(ARTICLE_UID, draft.documentId, 0, {
      files: [images[0].id, images[1].id],
      items: [{ file: images[2].id }],
    })

    await migrateSliderItems(strapi)

    const found = await strapi.documents(ARTICLE_UID).findOne({
      documentId: draft.documentId,
      populate: {
        blocks: { on: { 'shared.slider': { populate: { items: { populate: ['file'] } } } } },
      },
    })
    const slider = elementAt((found?.blocks ?? []) as unknown as ApiSlider[], 0)
    expect(slider.items.map((item) => item.file.url)).toEqual(['/uploads/laguna.png'])
  })

  it('marks the legacy slider files as obsolete in the admin', async () => {
    const components = adminComponents()
    const { metadatas } = await components.findConfiguration<'files'>(
      components.findComponent('shared.slider')
    )
    expect(metadatas.files.edit.description).toMatch(/Obsoleto/)
  })
})
