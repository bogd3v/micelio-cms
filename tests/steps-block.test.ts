import { describe, it, expect, beforeAll, afterAll } from '@jest/globals'
import request from 'supertest'
import { setupStrapi, cleanupStrapi } from './strapi'
import { defaultSiteRelation } from '../src/utils/default-site'
import { elementAt } from './helpers/elements'
import { ARTICLE_POPULATE, PAGE_POPULATE } from './helpers/frontend-queries'
import type { Answer } from './helpers/typed-reads'

// `shared.steps` (#466, first pull request): an ordered list of steps (`shared.step`), sometimes dated,
// allowed in `page.sections` and in `article.blocks`.

const FRONTEND_KEY = 'steps-block-frontend-token-0123456789abcdef'

type Data = Record<string, unknown>
type Status = 'draft' | 'published'
interface Steps extends Data {
  blockId: string
  items: Data[]
}

interface Documents {
  create(params: Data): Promise<{ documentId: string }>
  update(params: Data): Promise<unknown>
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

const FULL = { title: 'Install', text: 'Run the installer.', icon: 'rocket', date: '2026-03-01' }
const BARE = { title: 'Configure', text: 'Set the variables.' }
const STEPS = {
  __component: 'shared.steps',
  variant: 'timeline',
  iconStyle: 'filled',
  items: [FULL, BARE],
}
const TEXT = { __component: 'shared.rich-text', body: 'Before.' }

describe('shared.steps block', () => {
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
    '$name stores and serves steps in order, next to the other blocks',
    async (target) => {
      const documentId = await save(target, 'steps-full', [TEXT, STEPS, TEXT])
      for (const status of ['draft', 'published'] as const) {
        const blocks = await stored(target, documentId, status)
        expect(blocks).toMatchObject([TEXT, STEPS, TEXT])
        expect(blocks[1]).toMatchObject({ blockId: expect.stringMatching(/\S/) })
      }
      const populate = { [target.zone]: { on: { 'shared.steps': { populate: { items: true } } } } }
      expect(await served(target, 'steps-full', populate)).toMatchObject([STEPS])
    }
  )

  it.each(ZONES)("the frontend's query of today reads $name without its steps", async (target) => {
    await save(target, 'steps-today', [TEXT, STEPS, TEXT])
    expect(await served(target, 'steps-today', target.query)).toMatchObject([TEXT, TEXT])
  })

  it.each(ZONES)(
    '$name stores a step with no icon or date, and numbered steps with outline icons when neither is sent',
    async (target) => {
      const documentId = await save(target, 'steps-bare', [
        { __component: 'shared.steps', items: [BARE] },
      ])
      expect(await stored(target, documentId, 'published')).toMatchObject([
        { variant: 'numbered', iconStyle: 'outline', items: [{ ...BARE, icon: null, date: null }] },
      ])
    }
  )

  it.each(ZONES)(
    '$name gives each step an itemId of its own, which it keeps when the steps are reordered',
    async (target) => {
      const read = async (documentId: string) =>
        elementAt((await stored(target, documentId, 'draft')) as Steps[], 0)
      const documentId = await save(target, 'steps-ids', [STEPS], 'draft')
      const { blockId, items } = await read(documentId)
      const ids = items.map(({ itemId }) => itemId)
      expect(ids).toEqual([expect.stringMatching(/\S/), expect.stringMatching(/\S/)])
      expect(new Set(ids).size).toBe(2)

      const reordered = [...items]
        .reverse()
        .map(({ itemId, title, text, icon, date }) => ({ itemId, title, text, icon, date }))
      const data = { [target.zone]: [{ ...STEPS, blockId, items: reordered }] }
      await documents(target).update({ documentId, data })
      expect(await read(documentId)).toMatchObject({ blockId, items: reordered })
    }
  )

  it.each(ZONES)(
    '$name refuses a variant, an icon, an icon style or a date that does not exist',
    async (target) => {
      const draft = (slug: string, fields: Data) =>
        save(target, slug, [{ ...STEPS, ...fields }], 'draft')
      await expect(
        draft('steps-icon', { items: [{ ...FULL, icon: 'no-such-icon' }] })
      ).rejects.toMatchObject({ details: { code: 'iconInvalid' } })
      await expect(draft('steps-variant', { variant: 'cards' })).rejects.toThrow(/must be one of/)
      await expect(draft('steps-style', { iconStyle: 'duotone' })).rejects.toThrow(/must be one of/)
      await expect(
        draft('steps-date', { items: [{ ...FULL, date: 'last spring' }] })
      ).rejects.toThrow(/expected yyyy-MM-dd/)
    }
  )

  it.each(ZONES)(
    '$name publishes no empty list and no step without a title or a text, and keeps them in a draft',
    async (target) => {
      const incomplete = [[], [{ title: 'Install' }], [{ text: 'Run the installer.' }]]
      for (const [index, items] of incomplete.entries()) {
        const blocks = [{ __component: 'shared.steps', items }]
        await expect(save(target, `steps-refused-${index}`, blocks)).rejects.toMatchObject({
          name: 'ValidationError',
        })
        const documentId = await save(target, `steps-draft-${index}`, blocks, 'draft')
        expect(await stored(target, documentId, 'draft')).toMatchObject([{ items }])
      }
    }
  )
})
