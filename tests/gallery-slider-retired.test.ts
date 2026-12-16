import { describe, it, expect, beforeAll, afterAll } from '@jest/globals'
import { REUSABLE_BLOCK_UID, SITE_UID } from '@micelio/strapi-plugin-core/strapi-server'
import request from 'supertest'
import { setupStrapi, cleanupStrapi } from './strapi'
import { defaultSiteRelation } from '../src/utils/default-site'
import { migrateGallerySlider } from '../src/migrations/gallery-slider'
import {
  createImage,
  plantImages,
  plantSlider,
  retiredGalleryRows,
} from './helpers/retired-gallery'
import { elementAt } from './helpers/elements'
import {
  pluginService,
  serviceOf,
  type AdminLogin,
  type Answer,
  type ErrorBody,
} from './helpers/typed-reads'

// `shared.slider` and the `images` of a gallery are retired (#446, fourth pull request): closed to
// writes, hidden from the Content Manager, and registered for one release, so a frontend that still
// names them in its populate keeps working.

const ARTICLE_UID = 'api::article.article'
const ABOUT_UID = 'api::about.about'
const PAGE_UID = 'api::page.page'
const BUILD_KEY = 'gallery-retired-build-token-0123456789abcdef'
const saved = { ...process.env }

type Data = Record<string, unknown>

/** The components service of the content manager: what the test reads of a component. */
interface Components {
  findComponent(uid: string): { info: { displayName: string } }
  findConfiguration(component: object): Promise<{ layouts: { edit: { name: string }[][] } }>
}

const documents = (uid: string) =>
  strapi.documents(uid as typeof ARTICLE_UID) as unknown as {
    create(params: Data): Promise<{ documentId: string }>
    update(params: Data): Promise<unknown>
    clone(params: Data): Promise<unknown>
  }

const text = { __component: 'shared.rich-text', body: 'Allowed' }

describe('the retired shapes of a gallery', () => {
  let image: number
  let counter = 0

  /** The data of a document of `uid` with `blocks` in its dynamic zone. */
  const dataOf = async (uid: string, blocks: Data[]): Promise<Data> => {
    const slug = `retired-${++counter}`
    if (uid === ABOUT_UID) return { title: slug, blocks }
    if (uid === ARTICLE_UID) return { title: slug, slug, blocks }
    const site = await defaultSiteRelation(strapi)
    return uid === PAGE_UID
      ? { title: slug, slug, site, sections: blocks }
      : { name: slug, site, blocks }
  }

  beforeAll(async () => {
    process.env.BUILD_API_TOKEN = BUILD_KEY
    await setupStrapi()
    image = await createImage('retired.png')
  })

  afterAll(async () => {
    await cleanupStrapi()
    process.env = { ...saved }
  })

  it('refuses a save that sends shared.slider, naming gallery', async () => {
    for (const uid of [ARTICLE_UID, ABOUT_UID]) {
      const slider = { __component: 'shared.slider', items: [{ file: image }] }
      const refusal = {
        name: 'ValidationError',
        message: expect.stringContaining('gallery'),
        details: { errors: [{ path: ['blocks', '1', '__component'] }] },
      }
      await expect(
        documents(uid).create({ data: await dataOf(uid, [text, slider]) })
      ).rejects.toMatchObject(refusal)

      const { documentId } = await documents(uid).create({ data: await dataOf(uid, [text]) })
      await expect(
        documents(uid).update({ documentId, data: { blocks: [text, slider] } })
      ).rejects.toMatchObject(refusal)
    }
  })

  it('refuses a save that sends a gallery with images, naming items', async () => {
    for (const uid of [ARTICLE_UID, ABOUT_UID, PAGE_UID, REUSABLE_BLOCK_UID]) {
      const zone = uid === PAGE_UID ? 'sections' : 'blocks'
      const gallery = (images: unknown) => ({
        __component: 'section.gallery',
        items: [{ file: image }],
        images,
      })
      const refusal = {
        name: 'ValidationError',
        message: expect.stringContaining('items'),
        details: { errors: [{ path: [zone, '0', 'images'] }] },
      }
      for (const images of [[image], [{ id: image }], { set: [image] }, { connect: [image] }]) {
        await expect(
          documents(uid).create({ data: await dataOf(uid, [gallery(images)]) })
        ).rejects.toMatchObject(refusal)
      }

      // An empty `images` is what the Content Manager sends back.
      const { documentId } = await documents(uid).create({ data: await dataOf(uid, [gallery([])]) })
      for (const write of ['update', 'clone'] as const) {
        await expect(
          documents(uid)[write]({ documentId, data: { [zone]: [gallery([image])] } })
        ).rejects.toMatchObject(refusal)
      }
      for (const images of [null, { connect: [], disconnect: [image] }]) {
        await documents(uid).update({ documentId, data: { [zone]: [gallery(images)] } })
      }
    }
  })

  // Strapi takes a field that the schema hides out of a Content Manager request before the Document
  // Service sees it, so that request is not refused: the images are not stored.
  it('never stores images: refuses them in the content API, and the Content Manager drops them', async () => {
    const http = request(strapi.server.httpServer)
    const blocks = [{ __component: 'section.gallery', items: [{ file: image }], images: [image] }]
    const token = await serviceOf<{ create(token: object): Promise<{ accessKey: string }> }>(
      'admin::api-token'
    ).create({
      name: 'writer',
      description: '',
      type: 'full-access',
      lifespan: null,
    })
    const refused: Answer<ErrorBody> = await http
      .post('/api/articles')
      .set('Authorization', `Bearer ${token.accessKey}`)
      .send({ data: { title: 'Api', slug: 'api-images', blocks } })
    expect(refused.status).toBe(400)
    expect(refused.body.error.message).toContain('items')

    const admin = { email: 'retired@example.test', password: 'Retired-1234567' }
    await http
      .post('/admin/register-admin')
      .send({ firstname: 'Retired', lastname: 'Gallery', ...admin })
      .expect(200)
    const login: Answer<AdminLogin> = await http.post('/admin/login').send(admin).expect(200)
    const saved = await http
      .post(`/content-manager/collection-types/${ARTICLE_UID}?locale=en`)
      .set('Authorization', `Bearer ${login.body.data.token}`)
      .send({ title: 'Panel', slug: 'panel-images', blocks })
    expect(saved.status).toBe(201)
    expect((await retiredGalleryRows()).images).toBe(0)
  })

  it('a request whose populate names shared.slider and images still answers after the migration', async () => {
    const article = await documents(ARTICLE_UID).create({
      status: 'published',
      data: await dataOf(ARTICLE_UID, [text]),
    })
    await plantSlider(ARTICLE_UID, article.documentId, 0, {
      items: [{ file: image, caption: 'Kept' }],
    })
    const page = await documents(PAGE_UID).create({
      status: 'published',
      data: await dataOf(PAGE_UID, [{ __component: 'section.gallery', items: [{ file: image }] }]),
    })
    await plantImages(PAGE_UID, 'sections', page.documentId, 0, [image])
    await migrateGallerySlider(strapi)

    // `GALLERY`, and the slider of `ARTICLE_POPULATE`, as `server/lib/constants.ts` of micelio sends them.
    const items = { populate: { file: { fields: ['url'] }, credit: true } }
    const gallery = { populate: { images: { fields: ['url'] }, items } }
    const get = async <Row>(path: string, documentId: string, populate: Data): Promise<Row> => {
      const response: Answer<{ data: Row[] }> = await request(strapi.server.httpServer)
        .get(path)
        .set('Authorization', `Bearer ${BUILD_KEY}`)
        .query({ filters: { documentId: { $eq: documentId } }, locale: 'en', populate })
      expect(response.status).toBe(200)
      return elementAt(response.body.data, 0)
    }
    const slider = { populate: { items, files: { fields: ['url'] } } }
    const { blocks } = await get<{ blocks: Data[] }>('/api/articles', article.documentId, {
      blocks: { on: { 'shared.slider': slider, 'section.gallery': gallery } },
    })
    expect(blocks).toMatchObject([
      {
        __component: 'section.gallery',
        variant: 'slider',
        items: [{ file: { url: '/uploads/retired.png' }, caption: 'Kept' }],
      },
    ])
    const { sections } = await get<{ sections: { images?: unknown }[] }>(
      '/api/pages',
      page.documentId,
      {
        sections: { on: { 'section.gallery': gallery } },
      }
    )
    expect(sections).toMatchObject([
      { __component: 'section.gallery', items: [{ file: { url: '/uploads/retired.png' } }] },
    ])
    expect(elementAt(sections, 0).images ?? []).toEqual([])
  })

  it('creates a page from a template whose gallery was saved without items', async () => {
    const site = (await strapi.db.query(SITE_UID).findOne({ where: { isDefault: true } })) as {
      documentId: string
    }
    const template = (await strapi.documents('plugin::micelio.page-template' as never).create({
      data: {
        name: 'Saved on 0.10',
        site: site.documentId,
        // What the core kept of a gallery with images: its options, and no media.
        blocks: [{ block: 'gallery', component: 'section.gallery', data: { variant: 'masonry' } }],
      },
    } as never)) as { documentId: string }

    const created = await pluginService<{
      createPage(templateId: string, params: object): Promise<{ documentId: string }>
    }>('micelio', 'pageTemplates').createPage(template.documentId, { uid: PAGE_UID, site })

    const page = (await strapi.documents(PAGE_UID).findOne({
      documentId: created.documentId,
      populate: { sections: { populate: '*' } },
    } as never)) as unknown as { sections: Data[] }
    expect(page.sections).toMatchObject([
      { __component: 'section.gallery', variant: 'masonry', items: [] },
    ])
  })

  it('hides images from the Content Manager and says the slider is retired', async () => {
    const components = pluginService<Components>('content-manager', 'components')
    const { layouts } = await components.findConfiguration(
      components.findComponent('section.gallery')
    )
    const fields = layouts.edit.flat().map(({ name }) => name)
    expect(fields).toContain('items')
    expect(fields).not.toContain('images')
    expect(components.findComponent('shared.slider').info.displayName).toContain('retired')
  })
})
