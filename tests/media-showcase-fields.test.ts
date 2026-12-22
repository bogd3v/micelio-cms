import { describe, it, expect, beforeAll, afterAll } from '@jest/globals'
import request from 'supertest'
import { setupStrapi, cleanupStrapi } from './strapi'
import { createImage } from './helpers/response-fields-seed-base'
import { defaultSiteRelation } from '../src/utils/default-site'
import { elementAt } from './helpers/elements'
import { PAGE_POPULATE } from './helpers/frontend-queries'
import type { Answer } from './helpers/typed-reads'

// `section.media-showcase` gains `eyebrow` and `bullets`, a repeatable `section.media-bullet`
// (`text`, an optional `icon`, `itemId`), next to its other fields, which stay as they are (#463,
// first pull request). Nothing moves: no migration, and a block stored before reads `null` and an
// empty list.

const PAGE_UID = 'api::page.page'
const FRONTEND_KEY = 'media-showcase-frontend-token-0123456789abcdef'

type Data = Record<string, unknown>
type Section = Data & { bullets: Data[] }

interface Documents {
  create(params: Data): Promise<{ documentId: string }>
  update(params: Data): Promise<unknown>
  findOne(params: Data): Promise<{ sections: Section[] } | null>
}

const OLD = { variant: 'right', title: 'Showcase', text: 'Showcase **text**' }
const NEW = {
  eyebrow: 'Self-hosted',
  bullets: [{ text: 'Your data stays with you', icon: 'rocket' }, { text: 'No lock-in' }],
}

describe('the fields of section.media-showcase added by #463', () => {
  const documents = () => strapi.documents(PAGE_UID) as unknown as Documents
  let count = 0
  let media: number

  const showcase = (fields: Data) => ({
    __component: 'section.media-showcase',
    ...OLD,
    media,
    ...fields,
  })
  const save = async (fields: Data, status: 'draft' | 'published' = 'published') => {
    const slug = `media-showcase-fields-${++count}`
    const site = await defaultSiteRelation(strapi)
    const data = { title: slug, slug, site, sections: [showcase(fields)] }
    return (await documents().create({ status, data })).documentId
  }
  const sectionOf = async (documentId: string, status: 'draft' | 'published' = 'published') => {
    const populate = { media: true, bullets: true }
    const page = await documents().findOne({
      documentId,
      status,
      populate: { sections: { on: { 'section.media-showcase': { populate } } } },
    })
    return elementAt(page!.sections, 0)
  }
  /** The block of the page saved last, as the content API answers `populate`. */
  const servedSection = async (populate: unknown) => {
    const res: Answer<{ data: { sections: Section[] }[] }> = await request(strapi.server.httpServer)
      .get('/api/pages')
      .set('Authorization', `Bearer ${FRONTEND_KEY}`)
      .query({ filters: { slug: { $eq: `media-showcase-fields-${count}` } }, populate })
      .expect(200)
    return elementAt(elementAt(res.body.data, 0).sections, 0)
  }

  const saved = { ...process.env }

  beforeAll(async () => {
    process.env.FRONTEND_API_TOKEN = FRONTEND_KEY
    // The default limit, whatever the environment of the run sets.
    delete process.env.POPULATE_MAX_DEPTH
    await setupStrapi()
    media = await createImage('showcase.png')
  })

  afterAll(async () => {
    await cleanupStrapi()
    process.env = { ...saved }
  })

  it('a media showcase stores eyebrow and bullets next to its other fields', async () => {
    for (const status of ['draft', 'published'] as const) {
      const documentId = await save(NEW, status)
      expect(await sectionOf(documentId, status)).toMatchObject({
        ...OLD,
        ...NEW,
        media: { id: media },
      })
    }
    const populate = { bullets: true }
    expect(
      await servedSection({ sections: { on: { 'section.media-showcase': { populate } } } })
    ).toMatchObject({ ...OLD, ...NEW })
  })

  it('a media showcase without the new fields saves as before and reads them empty', async () => {
    expect(await sectionOf(await save({}))).toMatchObject({
      ...OLD,
      media: { id: media },
      eyebrow: null,
      bullets: [],
    })
  })

  it('gives each bullet an itemId of its own, which it keeps when the list is reordered', async () => {
    const documentId = await save(NEW, 'draft')
    const { blockId, bullets } = await sectionOf(documentId, 'draft')
    const ids = bullets.map(({ itemId }) => itemId)
    expect(ids).toEqual([expect.stringMatching(/\S/), expect.stringMatching(/\S/)])
    expect(new Set(ids).size).toBe(2)

    const reordered = [...bullets].reverse().map(({ itemId, text, icon }) => ({
      itemId,
      text,
      icon,
    }))
    const sections = [showcase({ blockId, bullets: reordered })]
    await documents().update({ documentId, data: { sections } })
    expect((await sectionOf(documentId, 'draft')).bullets).toMatchObject(reordered)
  })

  it("answers the frontend's query with the eyebrow and without the bullets", async () => {
    await save(NEW)
    const section = await servedSection(PAGE_POPULATE)
    expect(section).toMatchObject({ ...OLD, eyebrow: NEW.eyebrow })
    expect(section).not.toHaveProperty('bullets')
  })

  it('refuses to publish a bullet without a text, and keeps it in a draft', async () => {
    const bullets = [{ icon: 'rocket' }]
    await expect(save({ bullets })).rejects.toMatchObject({ name: 'ValidationError' })
    expect(await sectionOf(await save({ bullets }, 'draft'), 'draft')).toMatchObject({
      bullets: [{ text: null, icon: 'rocket' }],
    })
  })

  it('refuses a bullet whose icon is not a name of the catalogue', async () => {
    const bullets = [{ text: 'Point', icon: 'no-such-icon' }]
    await expect(save({ bullets }, 'draft')).rejects.toMatchObject({
      details: { code: 'iconInvalid' },
    })
  })
})
