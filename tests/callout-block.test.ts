import { describe, it, expect, beforeAll, afterAll } from '@jest/globals'
import request from 'supertest'
import { setupStrapi, cleanupStrapi } from './strapi'
import { defaultSiteRelation } from '../src/utils/default-site'
import { elementAt } from './helpers/elements'
import { ARTICLE_POPULATE, PAGE_POPULATE } from './helpers/frontend-queries'
import type { Answer } from './helpers/typed-reads'

// `shared.callout` (#464, first pull request): a note, tip, warning or danger beside the text, allowed
// in `page.sections` and in `article.blocks`. That its `body` has no heading is checked on save in
// `@micelio/strapi-plugin-core` (the second pull request), not here.

const FRONTEND_KEY = 'callout-block-frontend-token-0123456789abcdef'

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

const FULL = {
  kind: 'warning',
  title: 'Back up first',
  body: 'The upgrade **rewrites** the [database](https://example.com/db).',
  icon: 'rocket',
  iconStyle: 'filled',
}
const TEXT = { __component: 'shared.rich-text', body: 'Before.' }

describe('shared.callout block', () => {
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

  it.each(ZONES)('$name stores and serves a callout, next to the other blocks', async (target) => {
    const callout = { __component: 'shared.callout', ...FULL }
    const documentId = await save(target, 'callout-full', [TEXT, callout, TEXT])
    for (const status of ['draft', 'published'] as const) {
      const blocks = await stored(target, documentId, status)
      expect(blocks).toMatchObject([TEXT, callout, TEXT])
      expect(blocks[1]).toMatchObject({ blockId: expect.stringMatching(/\S/) })
    }
    const populate = { [target.zone]: { on: { 'shared.callout': true } } }
    expect(await served(target, 'callout-full', populate)).toMatchObject([callout])
  })

  it.each(ZONES)(
    "the frontend's query of today reads $name without its callout",
    async (target) => {
      await save(target, 'callout-today', [TEXT, { __component: 'shared.callout', ...FULL }, TEXT])
      expect(await served(target, 'callout-today', target.query)).toMatchObject([TEXT, TEXT])
    }
  )

  it.each(ZONES)(
    '$name stores every kind, and note and an outline icon when none is sent',
    async (target) => {
      const kinds = ['note', 'tip', 'warning', 'danger']
      const blocks = [...kinds, undefined].map((kind) => ({
        __component: 'shared.callout',
        body: 'Text',
        ...(kind && { kind }),
      }))
      const documentId = await save(target, 'callout-kinds', blocks)
      expect(await stored(target, documentId, 'published')).toMatchObject(
        [...kinds, 'note'].map((kind) => ({
          kind,
          body: 'Text',
          title: null,
          icon: null,
          iconStyle: 'outline',
        }))
      )
    }
  )

  it.each(ZONES)(
    '$name refuses a kind, an icon or an icon style that does not exist',
    async (target) => {
      const callout = { __component: 'shared.callout', ...FULL }
      await expect(
        save(target, 'callout-kind', [{ ...callout, kind: 'info' }], 'draft')
      ).rejects.toThrow(/must be one of/)
      await expect(
        save(target, 'callout-style', [{ ...callout, iconStyle: 'duotone' }], 'draft')
      ).rejects.toThrow(/must be one of/)
      await expect(
        save(target, 'callout-icon', [{ ...callout, icon: 'no-such-icon' }], 'draft')
      ).rejects.toMatchObject({ details: { code: 'iconInvalid' } })
    }
  )

  it.each(ZONES)(
    '$name publishes no callout without a body, and keeps it in a draft',
    async (target) => {
      const blocks = [{ __component: 'shared.callout', kind: 'tip' }]
      await expect(save(target, 'callout-empty', blocks)).rejects.toMatchObject({
        name: 'ValidationError',
      })
      const documentId = await save(target, 'callout-draft', blocks, 'draft')
      expect(await stored(target, documentId, 'draft')).toMatchObject([{ kind: 'tip', body: null }])
    }
  )
})
