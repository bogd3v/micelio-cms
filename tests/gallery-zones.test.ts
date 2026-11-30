import { describe, it, expect, beforeAll, afterAll } from '@jest/globals'
import request from 'supertest'
import { setupStrapi, cleanupStrapi } from './strapi'
import { defaultSiteRelation } from '../src/utils/default-site'
import { ABOUT_POPULATE, ARTICLE_POPULATE, PAGE_POPULATE } from './helpers/frontend-queries'

// `section.gallery` gains `items` (`shared.slide`: a file with its caption and credit) next to
// `images`, and is allowed in the `blocks` of an article and of the About page as well as in the
// `sections` of a page (#446, first pull request). Nothing is removed: `micelio` main asks a
// gallery only for its `images`, does not name `section.gallery` in an article or the About page,
// and still reads `shared.slider`, so every request it sends answers as before.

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

/** `PAGE_MEDIA` of micelio's `server/lib/constants.ts`. */
const PAGE_MEDIA = { fields: ['url', 'alternativeText', 'width', 'height', 'mime'] }

const ownWork = { kind: 'photo', author: 'Example Photographer', license: 'own-work' }

/** A gallery with both shapes: the `images` micelio main reads and the new `items`. */
const gallery = (images: number[], items: number[]) => ({
  __component: 'section.gallery',
  variant: 'grid',
  images,
  items: items.map((file, index) => ({ file, caption: `Pie ${index + 1}`, credit: ownWork })),
})

async function createImage(name: string): Promise<number> {
  const file = await strapi.db.query('plugin::upload.file').create({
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
  let images: number[]
  const http = () => request(strapi.server.httpServer)
  const get = async (path: string, query: Data) =>
    http().get(path).set('Authorization', `Bearer ${BUILD_KEY}`).query(query).expect(200)

  beforeAll(async () => {
    process.env.BUILD_API_TOKEN = BUILD_KEY
    await setupStrapi()
    images = await Promise.all(['quebrada.png', 'paramo.png', 'humedal.png'].map(createImage))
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
        blocks: [gallery([images[0]], [images[1], images[2]])],
      },
    })
    const about = await documents(ABOUT_UID).create({
      data: { title: 'Acerca de', blocks: [gallery([images[0]], [images[2]])] },
    })

    const storedArticle = await documents(ARTICLE_UID).findOne({
      documentId: article.documentId,
      populate: { blocks: GALLERY_READ },
    })
    const storedAbout = await documents(ABOUT_UID).findOne({
      documentId: about.documentId,
      populate: { blocks: GALLERY_READ },
    })

    const [inArticle] = storedArticle?.blocks ?? []
    expect(inArticle.__component).toBe('section.gallery')
    expect(inArticle.images?.map((file) => file.url)).toEqual(['/uploads/quebrada.png'])
    expect(inArticle.items?.map((item) => [item.file.url, item.caption])).toEqual([
      ['/uploads/paramo.png', 'Pie 1'],
      ['/uploads/humedal.png', 'Pie 2'],
    ])
    expect(inArticle.items?.[0].credit).toMatchObject(ownWork)

    const [inAbout] = storedAbout?.blocks ?? []
    expect(inAbout.__component).toBe('section.gallery')
    expect(inAbout.items?.map((item) => [item.file.url, item.caption])).toEqual([
      ['/uploads/humedal.png', 'Pie 1'],
    ])
    expect(inAbout.items?.[0].credit).toMatchObject(ownWork)
  })

  it("the populates of micelio main still answer a gallery's images and a slider", async () => {
    const slider = {
      __component: 'shared.slider',
      items: [{ file: images[1], caption: 'Frailejón', credit: ownWork }],
    }
    const withBoth = [slider, gallery([images[0]], [images[2]])]
    await documents(ARTICLE_UID).create({
      status: 'published',
      data: { title: 'Both shapes', slug: 'both-shapes', blocks: withBoth },
    })
    // The About page is a single type without drafts: the first test created it.
    const about = await documents(ABOUT_UID).findFirst()
    await documents(ABOUT_UID).update({
      documentId: about?.documentId,
      data: { blocks: withBoth },
    })
    await documents(PAGE_UID).create({
      status: 'published',
      data: {
        title: 'Gallery page',
        slug: 'gallery-page',
        site: await defaultSiteRelation(strapi),
        sections: [gallery([images[0], images[1]], [images[2]])],
      },
    })

    // An article and the About page: the slider answers as before; the gallery, which micelio
    // main does not name in a fragment populate, is stored and not returned.
    const articles = await get('/api/articles', {
      filters: { slug: { $eq: 'both-shapes' } },
      populate: ARTICLE_POPULATE,
    })
    const aboutPage = await get('/api/about', { populate: ABOUT_POPULATE })
    const zones = [articles.body.data[0].blocks, aboutPage.body.data.blocks] as ApiBlock[][]
    for (const blocks of zones) {
      expect(blocks.map((block) => block.__component)).toEqual(['shared.slider'])
      expect(blocks[0].items?.map((item) => [item.file.url, item.caption])).toEqual([
        ['/uploads/paramo.png', 'Frailejón'],
      ])
    }

    // A page: the gallery's images answer; its items, which micelio main does not ask for, do not.
    // The copied `PAGE_POPULATE`, then the gallery fragment of micelio main (`GALLERY` and `GROUP`).
    const fragments = [
      PAGE_POPULATE,
      {
        sections: { on: { 'section.gallery': { populate: { images: PAGE_MEDIA, group: true } } } },
      },
    ]
    for (const populate of fragments) {
      const pages = await get('/api/pages', {
        filters: { slug: { $eq: 'gallery-page' } },
        locale: 'en',
        populate,
      })
      const [section] = pages.body.data[0].sections as ApiBlock[]
      expect(section.__component).toBe('section.gallery')
      expect(section.images?.map((file) => file.url)).toEqual([
        '/uploads/quebrada.png',
        '/uploads/paramo.png',
      ])
      expect(section).not.toHaveProperty('items')
    }
  })
})
