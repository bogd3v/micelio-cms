import { describe, it, expect, beforeAll, afterAll } from '@jest/globals'
import request from 'supertest'
import { setupStrapi, cleanupStrapi } from './strapi'
import { defaultSiteRelation } from '../src/utils/default-site'
import { elementAt } from './helpers/elements'
import { ARTICLE_POPULATE, PAGE_POPULATE } from './helpers/frontend-queries'
import type { Answer } from './helpers/typed-reads'

// `shared.toc` (#456, first pull request): a table of contents, allowed in `page.sections` and in
// `article.blocks`. It stores a title and a depth, never the list.

const FRONTEND_KEY = 'toc-block-frontend-token-0123456789abcdef'

type Data = Record<string, unknown>
type Status = 'draft' | 'published'

interface Documents {
  create(params: Data): Promise<{ documentId: string }>
  findOne(params: Data): Promise<Data | null>
}

/** The two zones that allow the block, with the query the frontend sends today. */
const ZONES = [
  { name: 'a page', uid: 'api::page.page', zone: 'sections', route: 'pages', query: PAGE_POPULATE },
  {
    name: 'an article',
    uid: 'api::article.article',
    zone: 'blocks',
    route: 'articles',
    query: ARTICLE_POPULATE,
  },
] as const
type Zone = (typeof ZONES)[number]

const TOC = { __component: 'shared.toc', title: 'On this page', depth: 2 }
const TEXT = { __component: 'shared.rich-text', body: '## First\n\n### Second' }

describe('shared.toc block', () => {
  const documents = ({ uid }: Zone) => strapi.documents(uid) as unknown as Documents
  const savedEnv = { ...process.env }

  const save = async (target: Zone, slug: string, blocks: Data[], status: Status = 'published') => {
    const site = target.zone === 'sections' ? { site: await defaultSiteRelation(strapi) } : {}
    const data = { title: slug, slug, ...site, [target.zone]: blocks }
    return (await documents(target).create({ status, data })).documentId
  }
  const stored = async (target: Zone, documentId: string, status: Status) => {
    const populate = { [target.zone]: { populate: '*' } }
    const found = await documents(target).findOne({ documentId, status, populate })
    return found![target.zone] as Data[]
  }
  /** The blocks of a published entry, as the content API answers `populate` to the frontend. */
  const served = async (target: Zone, slug: string, populate: unknown) => {
    const res: Answer<{ data: Data[] }> = await request(strapi.server.httpServer)
      .get(`/api/${target.route}`)
      .set('Authorization', `Bearer ${FRONTEND_KEY}`)
      .query({ filters: { slug: { $eq: slug } }, populate })
      .expect(200)
    return elementAt(res.body.data, 0)[target.zone] as Data[]
  }

  beforeAll(async () => {
    process.env.FRONTEND_API_TOKEN = FRONTEND_KEY
    await setupStrapi()
  })

  afterAll(async () => {
    await cleanupStrapi()
    process.env = { ...savedEnv }
  })

  it.each(ZONES)(
    '$name stores and serves the title, the depth and a blockId, and nothing else',
    async (target) => {
      const whole = { id: expect.anything(), ...TOC, blockId: expect.stringMatching(/\S/) }
      const documentId = await save(target, 'toc-full', [TOC, TEXT])
      for (const status of ['draft', 'published'] as const) {
        const blocks = await stored(target, documentId, status)
        expect(blocks).toMatchObject([TOC, TEXT])
        expect(blocks[0]).toEqual(whole)
      }
      const populate = { [target.zone]: { on: { 'shared.toc': true } } }
      expect(await served(target, 'toc-full', populate)).toEqual([whole])
    }
  )

  it.each(ZONES)("the frontend's query of today reads $name without its toc", async (target) => {
    await save(target, 'toc-today', [TEXT, TOC, TEXT])
    expect(await served(target, 'toc-today', target.query)).toMatchObject([TEXT, TEXT])
  })

  it.each(ZONES)(
    '$name stores a toc with no title, and depth 3 when none is sent',
    async (target) => {
      const documentId = await save(target, 'toc-bare', [{ __component: 'shared.toc' }])
      expect(await stored(target, documentId, 'published')).toMatchObject([
        { title: null, depth: 3 },
      ])
    }
  )

  it.each(ZONES)('$name publishes no toc with a depth other than 2 or 3', async (target) => {
    // Strapi checks `min` on publish only, and `max` on every save: a draft may hold a depth below 2, not above 3.
    const draft = await save(target, 'toc-draft', [{ ...TOC, depth: 1 }], 'draft')
    expect(await stored(target, draft, 'draft')).toMatchObject([{ depth: 1 }])
    await expect(
      save(target, 'toc-draft-4', [{ ...TOC, depth: 4 }], 'draft')
    ).rejects.toMatchObject({ name: 'ValidationError' })
    for (const depth of [1, 4, 2.5, null]) {
      await expect(save(target, 'toc-refused', [{ ...TOC, depth }])).rejects.toMatchObject({
        name: 'ValidationError',
      })
    }
  })
})
