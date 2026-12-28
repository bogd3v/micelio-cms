import { describe, it, expect, beforeAll, afterAll } from '@jest/globals'
import request from 'supertest'
import { setupStrapi, cleanupStrapi } from './strapi'
import { defaultSiteRelation } from '../src/utils/default-site'
import { elementAt } from './helpers/elements'
import { ARTICLE_POPULATE, PAGE_POPULATE } from './helpers/frontend-queries'
import type { Answer } from './helpers/typed-reads'

// `shared.comparison` (#457, first pull request): options side by side, a column per option and a row
// per feature, allowed in `page.sections` and in `article.blocks`. That a row has one cell per column
// is for `@micelio/strapi-plugin-core` to check on save (the second pull request), not for this one.

const FRONTEND_KEY = 'comparison-block-frontend-token-0123456789ab'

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

const COLUMNS = [
  { label: 'Static', highlighted: false },
  { label: 'Server', highlighted: true },
]
const ROWS = [
  { feature: 'Works offline', cells: [{ value: 'yes' }, { value: 'no' }] },
  { feature: 'Search', cells: [{ value: 'partial' }, { value: 'text', text: 'Full text' }] },
]
const COMPARISON = {
  __component: 'shared.comparison',
  variant: 'cards',
  columns: COLUMNS,
  rows: ROWS,
}
const TEXT = { __component: 'shared.rich-text', body: 'Before.' }
/** What reads the whole block: its cells are two levels inside it. */
const FRAGMENT = {
  on: {
    'shared.comparison': { populate: { columns: true, rows: { populate: { cells: true } } } },
    'shared.rich-text': true,
  },
}

describe('shared.comparison block', () => {
  const documents = ({ uid }: Zone) => strapi.documents(uid) as unknown as Documents
  const savedEnv = { ...process.env }

  const save = async (target: Zone, slug: string, blocks: Data[], status: Status = 'published') => {
    const site = target.zone === 'sections' ? { site: await defaultSiteRelation(strapi) } : {}
    const data = { title: slug, slug, ...site, [target.zone]: blocks }
    return (await documents(target).create({ status, data })).documentId
  }
  const stored = async (target: Zone, documentId: string, status: Status) => {
    const populate = { [target.zone]: FRAGMENT }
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
    '$name stores and serves the columns, the rows and the cells in order, with their ids',
    async (target) => {
      const documentId = await save(target, 'comparison-full', [TEXT, COMPARISON, TEXT])
      const id = expect.stringMatching(/\S/)
      const whole = {
        ...COMPARISON,
        blockId: id,
        columns: COLUMNS.map((column) => ({ ...column, itemId: id })),
        rows: ROWS.map((row) => ({ ...row, itemId: id })),
      }
      for (const status of ['draft', 'published'] as const) {
        expect(await stored(target, documentId, status)).toMatchObject([TEXT, whole, TEXT])
      }
      const answer = await served(target, 'comparison-full', { [target.zone]: FRAGMENT })
      expect(answer).toMatchObject([TEXT, whole, TEXT])
    }
  )

  it.each(ZONES)(
    "the frontend's query of today reads $name without its comparison",
    async (target) => {
      await save(target, 'comparison-today', [TEXT, COMPARISON, TEXT])
      expect(await served(target, 'comparison-today', target.query)).toMatchObject([TEXT, TEXT])
    }
  )

  it.each(ZONES)(
    '$name stores the variant table, a column not highlighted and a cell with no text when none is sent',
    async (target) => {
      const rows = [{ feature: 'Works offline', cells: [{ value: 'yes' }] }]
      const block = { __component: 'shared.comparison', columns: [{ label: 'Static' }], rows }
      const documentId = await save(target, 'comparison-bare', [block])
      expect(await stored(target, documentId, 'published')).toMatchObject([
        {
          variant: 'table',
          columns: [{ label: 'Static', highlighted: false }],
          rows: [{ feature: 'Works offline', cells: [{ value: 'yes', text: null }] }],
        },
      ])
    }
  )

  it.each(ZONES)('$name refuses a variant or a cell value that does not exist', async (target) => {
    const draft = (slug: string, fields: Data) =>
      save(target, slug, [{ ...COMPARISON, ...fields }], 'draft')
    await expect(draft('comparison-variant', { variant: 'list' })).rejects.toThrow(/must be one of/)
    for (const value of ['Yes', 'maybe']) {
      const rows = [{ feature: 'Search', cells: [{ value }, { value: 'no' }] }]
      await expect(draft('comparison-value', { rows })).rejects.toThrow(/must be one of/)
    }
  })

  it.each(ZONES)(
    '$name publishes no empty list and no column, row or cell without its label, feature or value, and keeps them in a draft',
    async (target) => {
      const cells = [{ value: 'yes' }]
      const incomplete = [
        { columns: [] },
        { columns: [{ highlighted: true }] },
        { rows: [] },
        { rows: [{ cells }] },
        { rows: [{ feature: 'Search', cells: [] }] },
        { rows: [{ feature: 'Search', cells: [{ text: 'Full text' }] }] },
      ]
      for (const [index, fields] of incomplete.entries()) {
        const complete = { columns: [{ label: 'Static' }], rows: [{ feature: 'Search', cells }] }
        const blocks = [{ __component: 'shared.comparison', ...complete, ...fields }]
        await expect(save(target, `comparison-refused-${index}`, blocks)).rejects.toMatchObject({
          name: 'ValidationError',
        })
        const documentId = await save(target, `comparison-draft-${index}`, blocks, 'draft')
        expect(await stored(target, documentId, 'draft')).toMatchObject([fields])
      }
    }
  )
})
