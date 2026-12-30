import { describe, it, expect, beforeAll, afterAll } from '@jest/globals'
import request from 'supertest'
import { setupStrapi, cleanupStrapi } from './strapi'
import { defaultSiteRelation } from '../src/utils/default-site'
import { elementAt } from './helpers/elements'
import { ARTICLE_POPULATE, PAGE_POPULATE } from './helpers/frontend-queries'
import type { Answer } from './helpers/typed-reads'

// `shared.changelog` (#450, first pull request): release notes, an entry per version, allowed in
// `page.sections` and in `article.blocks`. That a body has no headings and that an entry names a tag
// once is for `@micelio/strapi-plugin-core` to check on save (the second pull request), not for this
// one; showing the entries newest first is for micelio's renderer (the third).

const FRONTEND_KEY = 'changelog-block-frontend-token-0123456789abc'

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

/** Written oldest first, so an answer in this order shows that nothing sorts the entries. */
const ENTRIES = [
  {
    version: '1.0.0',
    date: '2026-03-02',
    title: 'First release',
    body: 'It **works**.',
    tags: [{ value: 'added' }],
  },
  {
    version: '1.1.0',
    date: '2026-05-04',
    title: 'Every kind of change',
    body: '- One\n- Two',
    tags: ['security', 'removed', 'fixed', 'changed', 'added'].map((value) => ({ value })),
  },
]
const CHANGELOG = { __component: 'shared.changelog', entries: ENTRIES }
const TEXT = { __component: 'shared.rich-text', body: 'Before.' }
/** What reads the whole block: its tags are two levels inside it. */
const FRAGMENT = {
  on: {
    'shared.changelog': { populate: { entries: { populate: { tags: true } } } },
    'shared.rich-text': true,
  },
}

describe('shared.changelog block', () => {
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
    '$name stores and serves the entries and their tags in the order written, with their ids',
    async (target) => {
      const documentId = await save(target, 'changelog-full', [TEXT, CHANGELOG, TEXT])
      const id = expect.stringMatching(/\S/)
      const whole = {
        ...CHANGELOG,
        blockId: id,
        entries: ENTRIES.map((entry) => ({ ...entry, itemId: id })),
      }
      for (const status of ['draft', 'published'] as const) {
        expect(await stored(target, documentId, status)).toMatchObject([TEXT, whole, TEXT])
      }
      const answer = await served(target, 'changelog-full', { [target.zone]: FRAGMENT })
      expect(answer).toMatchObject([TEXT, whole, TEXT])
    }
  )

  it.each(ZONES)(
    "the frontend's query of today reads $name without its changelog",
    async (target) => {
      await save(target, 'changelog-today', [TEXT, CHANGELOG, TEXT])
      expect(await served(target, 'changelog-today', target.query)).toMatchObject([TEXT, TEXT])
    }
  )

  it.each(ZONES)('$name publishes an entry with only its version and date', async (target) => {
    const entry = { version: '2026.05', date: '2026-05-04' }
    const block = { __component: 'shared.changelog', entries: [entry] }
    const documentId = await save(target, 'changelog-bare', [block])
    expect(await stored(target, documentId, 'published')).toMatchObject([
      { entries: [{ ...entry, title: null, body: null, tags: [] }] },
    ])
  })

  it.each(ZONES)('$name refuses a tag or a date that does not exist', async (target) => {
    const draft = (slug: string, fields: Data) => {
      const entries = [{ version: '1.0.0', date: '2026-03-02', ...fields }]
      return save(target, slug, [{ __component: 'shared.changelog', entries }], 'draft')
    }
    for (const value of ['Added', 'deprecated']) {
      await expect(draft('changelog-tag', { tags: [{ value }] })).rejects.toThrow(/must be one of/)
    }
    await expect(draft('changelog-date', { date: 'last May' })).rejects.toThrow(
      /expected yyyy-MM-dd/
    )
  })

  it.each(ZONES)(
    '$name publishes no empty list, no entry without its version or date and no tag without its value, and keeps them in a draft',
    async (target) => {
      const complete = { version: '1.0.0', date: '2026-03-02' }
      const incomplete = [
        [],
        [{ version: '1.0.0' }],
        [{ date: '2026-03-02' }],
        [{ ...complete, tags: [{}] }],
      ]
      for (const [index, entries] of incomplete.entries()) {
        const blocks = [{ __component: 'shared.changelog', entries }]
        await expect(save(target, `changelog-refused-${index}`, blocks)).rejects.toMatchObject({
          name: 'ValidationError',
        })
        const documentId = await save(target, `changelog-draft-${index}`, blocks, 'draft')
        expect(await stored(target, documentId, 'draft')).toMatchObject([{ entries }])
      }
    }
  )
})
