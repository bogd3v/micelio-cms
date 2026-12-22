import { describe, it, expect, beforeAll, afterAll } from '@jest/globals'
import request from 'supertest'
import { setupStrapi, cleanupStrapi } from './strapi'
import { defaultSiteRelation } from '../src/utils/default-site'
import { elementAt } from './helpers/elements'
import { PAGE_POPULATE } from './helpers/frontend-queries'
import type { Answer } from './helpers/typed-reads'

// `section.plan` gains `featureItems` (a repeatable `section.plan-feature`), `prices` (a repeatable
// `section.plan-price`), `currency`, `priceNote` and `highlightLabel` next to `features`, `price` and
// `period`, which stay as they are (#469, first pull request). Nothing moves: no migration, and a plan
// stored before reads empty lists and `null`.

const PAGE_UID = 'api::page.page'
const FRONTEND_KEY = 'plan-fields-frontend-token-0123456789abcdef'

type Data = Record<string, unknown>
type Sections = (Data & { plans: Data[] })[]

interface Documents {
  create(params: Data): Promise<{ documentId: string }>
  findOne(params: Data): Promise<{ sections: Sections } | null>
}

const OLD = { name: 'Team', price: '$5', period: 'per month', features: 'Backups\nSupport' }
const NEW = {
  featureItems: [
    { itemId: 'item-1', text: 'Backups', included: true, icon: 'rocket' },
    { itemId: 'item-2', text: 'Support', included: false, icon: null },
  ],
  prices: [
    { period: 'month', amount: '20.000' },
    { period: 'year', amount: '200.000' },
    { period: 'once', amount: '900.000' },
  ],
  currency: 'COP',
  priceNote: 'from',
  highlightLabel: 'Most chosen',
}

describe('the fields of section.plan added by #469', () => {
  const documents = () => strapi.documents(PAGE_UID) as unknown as Documents
  let count = 0

  const save = async (plan: Data, status: 'draft' | 'published' = 'published') => {
    const slug = `plan-fields-${++count}`
    const site = await defaultSiteRelation(strapi)
    const sections = [{ __component: 'section.pricing', plans: [plan] }]
    const data = { title: slug, slug, site, sections }
    return (await documents().create({ status, data })).documentId
  }
  const planOf = async (documentId: string, status: 'draft' | 'published' = 'published') => {
    const plans = { populate: { featureItems: true, prices: true, link: true } }
    const page = await documents().findOne({
      documentId,
      status,
      populate: { sections: { on: { 'section.pricing': { populate: { plans } } } } },
    })
    return elementAt(elementAt(page!.sections, 0).plans, 0)
  }

  const saved = { ...process.env }

  beforeAll(async () => {
    process.env.FRONTEND_API_TOKEN = FRONTEND_KEY
    // The default limit, whatever the environment of the run sets.
    delete process.env.POPULATE_MAX_DEPTH
    await setupStrapi()
  })

  afterAll(async () => {
    await cleanupStrapi()
    process.env = { ...saved }
  })

  /** The first plan of the page `plan-fields-<count>` as the content API answers `populate`. */
  const servedPlan = async (populate: unknown) => {
    const res: Answer<{ data: { sections: Sections }[] }> = await request(strapi.server.httpServer)
      .get('/api/pages')
      .set('Authorization', `Bearer ${FRONTEND_KEY}`)
      .query({ filters: { slug: { $eq: `plan-fields-${count}` } }, populate })
      .expect(200)
    return elementAt(elementAt(elementAt(res.body.data, 0).sections, 0).plans, 0)
  }

  it('a plan stores featureItems, prices, currency, priceNote and highlightLabel next to features, price and period', async () => {
    for (const status of ['draft', 'published'] as const) {
      const documentId = await save({ ...OLD, ...NEW }, status)
      expect(await planOf(documentId, status)).toMatchObject({ ...OLD, ...NEW })
    }
    const plans = { populate: { featureItems: true, prices: true } }
    expect(
      await servedPlan({ sections: { on: { 'section.pricing': { populate: { plans } } } } })
    ).toMatchObject({ ...OLD, ...NEW })
  })

  it('a plan of the old shape saves as before and reads the new fields empty', async () => {
    expect(await planOf(await save(OLD))).toMatchObject({
      ...OLD,
      recommended: false,
      featureItems: [],
      prices: [],
      currency: null,
      priceNote: null,
      highlightLabel: null,
    })
  })

  it("answers the frontend's query with the old fields and the three strings, and without the two lists", async () => {
    await save({ ...OLD, ...NEW })
    const plan = await servedPlan(PAGE_POPULATE)
    const { currency, priceNote, highlightLabel } = NEW
    expect(plan).toMatchObject({ ...OLD, currency, priceNote, highlightLabel })
    expect(plan).not.toHaveProperty('featureItems')
    expect(plan).not.toHaveProperty('prices')
  })

  it('includes a feature that does not say so', async () => {
    const documentId = await save({ ...OLD, featureItems: [{ text: 'Backups' }] })
    expect(await planOf(documentId)).toMatchObject({
      featureItems: [{ text: 'Backups', included: true, icon: null }],
    })
  })

  it.each(['cop', 'COPS', '$', 'CO'])(
    'refuses to publish a plan whose currency is %j, and keeps it in a draft',
    async (currency) => {
      await expect(save({ ...OLD, currency })).rejects.toMatchObject({ name: 'ValidationError' })
      expect(await planOf(await save({ ...OLD, currency }, 'draft'), 'draft')).toMatchObject({
        currency,
      })
    }
  )

  it.each([
    ['a price without an amount', { prices: [{ period: 'month' }] }],
    ['a price without a period', { prices: [{ amount: '5' }] }],
    ['a price of another period', { prices: [{ period: 'week', amount: '5' }] }],
    ['a feature without a text', { featureItems: [{ included: true }] }],
  ])('refuses to publish a plan with %s', async (_what, fields) => {
    await expect(save({ ...OLD, ...fields })).rejects.toMatchObject({ name: 'ValidationError' })
  })

  it('refuses a feature whose icon is not a name of the catalogue', async () => {
    const featureItems = [{ text: 'Backups', icon: 'no-such-icon' }]
    await expect(save({ ...OLD, featureItems }, 'draft')).rejects.toMatchObject({
      details: { code: 'iconInvalid' },
    })
  })
})
