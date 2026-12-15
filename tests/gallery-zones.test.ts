import { describe, it, expect, beforeAll, afterAll } from '@jest/globals'
import request from 'supertest'
import { setupStrapi, cleanupStrapi } from './strapi'
import { defaultSiteRelation } from '../src/utils/default-site'
import { plantImages, plantSlider } from './helpers/retired-gallery'
import { ABOUT_POPULATE, ARTICLE_POPULATE, PAGE_POPULATE } from './helpers/frontend-queries'
import { elementAt, present } from './helpers/elements'
import { rowsOf, type Answer } from './helpers/typed-reads'

// `section.gallery` takes `items` (`shared.slide`: a file with its caption and credit) and is
// allowed in the `blocks` of an article and of the About page as well as in the `sections` of a
// page (#446). Its `images` and `shared.slider` are retired and stay registered for one release:
// `micelio` main names them in its populates, so content not migrated yet still answers.

const ARTICLE_UID = 'api::article.article'
const ABOUT_UID = 'api::about.about'
const PAGE_UID = 'api::page.page'
const BUILD_KEY = 'gallery-zones-build-token-0123456789abcdef'
const saved = { ...process.env }

type Data = Record<string, unknown>

interface ApiFile {
  url: string
}
interface ApiItem {
  file: ApiFile
  caption?: string | null
  credit?: Data | null
}
interface ApiBlock {
  __component: string
  images?: ApiFile[]
  items?: ApiItem[]
  files?: ApiFile[]
}

const ownWork = { kind: 'photo', author: 'Example Photographer', license: 'own-work' }

const gallery = (items: number[]) => ({
  __component: 'section.gallery',
  variant: 'grid',
  items: items.map((file, index) => ({ file, caption: `Pie ${index + 1}`, credit: ownWork })),
})

async function createImage(name: string): Promise<number> {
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

/** Strapi's document service, typed as the suites call it. */
const documents = (uid: string) =>
  strapi.documents(uid as typeof ARTICLE_UID) as unknown as {
    create(params: Data): Promise<{ documentId: string }>
    findOne(params: Data): Promise<{ blocks?: ApiBlock[]; sections?: ApiBlock[] } | null>
    findFirst(params?: Data): Promise<{ documentId: string } | null>
    update(params: Data): Promise<unknown>
  }

/** The populate that reads every field of a stored gallery. */
const GALLERY_READ = {
  on: {
    'section.gallery': {
      populate: { images: true, items: { populate: { file: true, credit: true } } },
    },
  },
}

describe('section.gallery with items, in articles, the About page and pages', () => {
  let images: [number, number, number]
  const http = () => request(strapi.server.httpServer)
  const get = async <Body>(path: string, query: Data): Promise<Answer<Body>> =>
    http().get(path).set('Authorization', `Bearer ${BUILD_KEY}`).query(query).expect(200)

  beforeAll(async () => {
    process.env.BUILD_API_TOKEN = BUILD_KEY
    await setupStrapi()
    images = await Promise.all([
      createImage('quebrada.png'),
      createImage('paramo.png'),
      createImage('humedal.png'),
    ])
  })

  afterAll(async () => {
    await cleanupStrapi()
    process.env = { ...saved }
  })

  it('an article and the About page store a section.gallery with items', async () => {
    const article = await documents(ARTICLE_UID).create({
      data: {
        title: 'Gallery article',
        slug: 'gallery-article',
        blocks: [gallery([images[1], images[2]])],
      },
    })
    const about = await documents(ABOUT_UID).create({
      data: { title: 'Acerca de', blocks: [gallery([images[2]])] },
    })

    const storedArticle = await documents(ARTICLE_UID).findOne({
      documentId: article.documentId,
      populate: { blocks: GALLERY_READ },
    })
    const storedAbout = await documents(ABOUT_UID).findOne({
      documentId: about.documentId,
      populate: { blocks: GALLERY_READ },
    })

    const inArticle = elementAt(storedArticle?.blocks ?? [], 0)
    expect(inArticle.__component).toBe('section.gallery')
    expect(inArticle.items?.map((item) => [item.file.url, item.caption])).toEqual([
      ['/uploads/paramo.png', 'Pie 1'],
      ['/uploads/humedal.png', 'Pie 2'],
    ])
    expect(elementAt(present(inArticle.items, 'items'), 0).credit).toMatchObject(ownWork)

    const inAbout = elementAt(storedAbout?.blocks ?? [], 0)
    expect(inAbout.__component).toBe('section.gallery')
    expect(inAbout.items?.map((item) => [item.file.url, item.caption])).toEqual([
      ['/uploads/humedal.png', 'Pie 1'],
    ])
    expect(elementAt(present(inAbout.items, 'items'), 0).credit).toMatchObject(ownWork)
  })

  it("the populates of micelio main still answer a gallery's images and a slider", async () => {
    // A save refuses both retired shapes: they are stored as a release before did.
    const slider = { items: [{ file: images[1], caption: 'Frailejón', credit: ownWork }] }
    const withBoth = [
      { __component: 'shared.rich-text', body: 'placeholder' },
      gallery([images[2]]),
    ]
    const article = await documents(ARTICLE_UID).create({
      status: 'published',
      data: { title: 'Both shapes', slug: 'both-shapes', blocks: withBoth },
    })
    // The About page is a single type without drafts: the first test created it.
    const about = await documents(ABOUT_UID).findFirst()
    await documents(ABOUT_UID).update({
      documentId: about?.documentId,
      data: { blocks: withBoth },
    })
    for (const [uid, documentId] of [
      [ARTICLE_UID, article.documentId],
      [ABOUT_UID, about?.documentId ?? ''],
    ] as const) {
      await plantSlider(uid, documentId, 0, slider)
      await plantImages(uid, 'blocks', documentId, 1, [images[0]])
    }
    const page = await documents(PAGE_UID).create({
      status: 'published',
      data: {
        title: 'Gallery page',
        slug: 'gallery-page',
        site: await defaultSiteRelation(strapi),
        sections: [gallery([images[2]])],
      },
    })
    await plantImages(PAGE_UID, 'sections', page.documentId, 0, [images[0], images[1]])

    // An article and the About page: the slider and both lists of the gallery answer.
    const articles = await get<{ data: { blocks: ApiBlock[] }[] }>('/api/articles', {
      filters: { slug: { $eq: 'both-shapes' } },
      populate: ARTICLE_POPULATE,
    })
    const aboutPage = await get<{ data: { blocks: ApiBlock[] } }>('/api/about', {
      populate: ABOUT_POPULATE,
    })
    const zones = [elementAt(articles.body.data, 0).blocks, aboutPage.body.data.blocks]
    for (const blocks of zones) {
      expect(blocks.map((block) => block.__component)).toEqual(['shared.slider', 'section.gallery'])
      expect(elementAt(blocks, 0).items?.map((item) => [item.file.url, item.caption])).toEqual([
        ['/uploads/paramo.png', 'Frailejón'],
      ])
      expect(elementAt(blocks, 1).images?.map((file) => file.url)).toEqual([
        '/uploads/quebrada.png',
      ])
      expect(elementAt(blocks, 1).items?.map((item) => item.file.url)).toEqual([
        '/uploads/humedal.png',
      ])
    }

    const pages = await get<{ data: { sections: ApiBlock[] }[] }>('/api/pages', {
      filters: { slug: { $eq: 'gallery-page' } },
      locale: 'en',
      populate: PAGE_POPULATE,
    })
    const section = elementAt(elementAt(pages.body.data, 0).sections, 0)
    expect(section.__component).toBe('section.gallery')
    expect(section.images?.map((file) => file.url)).toEqual([
      '/uploads/quebrada.png',
      '/uploads/paramo.png',
    ])
    expect(section.items?.map((item) => item.file.url)).toEqual(['/uploads/humedal.png'])
  })
})
