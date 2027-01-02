import { describe, it, expect, beforeAll, afterAll } from '@jest/globals'
import { REUSABLE_BLOCK_UID } from '@micelio/strapi-plugin-core/strapi-server'
import { setupStrapi, cleanupStrapi } from './strapi'
import { createImage } from './helpers/response-fields-seed-base'
import { defaultSiteRelation } from '../src/utils/default-site'
import { migrateHeroBackground } from '../src/migrations/hero-background'

// The boot migration of #460, fourth pull request: a `full-bleed` hero with `media` and no
// `background` moves its `media` to `background`, in drafts and published versions; every other
// hero keeps what it has.

const PAGE_UID = 'api::page.page'
const VERSIONS = ['draft', 'published'] as const

type Data = Record<string, unknown>

interface Hero {
  variant: string
  title: string
  media?: { id: number } | null
  background?: { id: number } | null
}

const documents = (uid: string) =>
  strapi.documents(uid as typeof PAGE_UID) as unknown as {
    create(params: Data): Promise<{ documentId: string }>
    findOne(params: Data): Promise<Record<string, Hero[]> | null>
  }

const HERO_READ = { on: { 'section.hero': { populate: ['media', 'background'] } } }

/** The variant, title and the ids of `media` and `background` of each hero of the zone. */
const heroesOf = async (uid: string, zone: string, documentId: string, status?: string) =>
  (
    (await documents(uid).findOne({ documentId, status, populate: { [zone]: HERO_READ } }))?.[
      zone
    ] ?? []
  ).map((hero) => ({
    variant: hero.variant,
    title: hero.title,
    media: hero.media?.id ?? null,
    background: hero.background?.id ?? null,
  }))

const hero = (variant: string, title: string, fields: Data = {}) => ({
  __component: 'section.hero',
  variant,
  title,
  ...fields,
})

describe('the hero background boot migration', () => {
  let a: number
  let b: number
  let count = 0

  const page = async (sections: Data[]) => {
    count += 1
    const slug = `hero-background-${count}`
    const { documentId } = await documents(PAGE_UID).create({
      status: 'published',
      data: { title: slug, slug, site: await defaultSiteRelation(strapi), sections },
    })
    return documentId
  }

  beforeAll(async () => {
    await setupStrapi()
    a = await createImage('hero-a.png')
    b = await createImage('hero-b.png')
  })

  afterAll(async () => {
    await cleanupStrapi()
  })

  it('moves media to background on a full-bleed hero and leaves the others', async () => {
    const documentId = await page([
      hero('full-bleed', 'Moves', { media: a }),
      hero('full-bleed', 'Keeps both', { media: a, background: b }),
      hero('full-bleed', 'Background only', { background: b }),
      hero('full-bleed', 'Empty'),
      hero('centered', 'Centered', { media: a }),
      hero('split', 'Split', { media: b, background: a }),
    ])
    const reusable = await documents(REUSABLE_BLOCK_UID).create({
      data: {
        name: 'Reusable hero',
        site: await defaultSiteRelation(strapi),
        blocks: [hero('full-bleed', 'Shared', { media: b })],
      },
    })

    // Two versions of the page (draft and published) and the reusable block's draft.
    expect(await migrateHeroBackground(strapi)).toBe(3)

    for (const status of VERSIONS) {
      expect(await heroesOf(PAGE_UID, 'sections', documentId, status)).toEqual([
        { variant: 'full-bleed', title: 'Moves', media: null, background: a },
        { variant: 'full-bleed', title: 'Keeps both', media: a, background: b },
        { variant: 'full-bleed', title: 'Background only', media: null, background: b },
        { variant: 'full-bleed', title: 'Empty', media: null, background: null },
        { variant: 'centered', title: 'Centered', media: a, background: null },
        { variant: 'split', title: 'Split', media: b, background: a },
      ])
    }
    expect(await heroesOf(REUSABLE_BLOCK_UID, 'blocks', reusable.documentId)).toEqual([
      { variant: 'full-bleed', title: 'Shared', media: null, background: b },
    ])
  })

  it('a second run changes nothing', async () => {
    await page([hero('full-bleed', 'Twice', { media: a }), hero('split', 'Split', { media: b })])
    expect(await migrateHeroBackground(strapi)).toBe(2)
    const stored = async () => ({
      heroes: await strapi.db.query('section.hero').findMany({
        populate: { media: { select: ['id'] }, background: { select: ['id'] } },
        orderBy: { id: 'asc' },
      }),
      links: await strapi.db
        .connection('files_related_mph')
        .where({ related_type: 'section.hero' })
        .orderBy('id'),
    })
    const before = await stored()

    expect(await migrateHeroBackground(strapi)).toBe(0)

    expect(await stored()).toEqual(before)
  })

  it('runs at boot, so an upgraded site draws the background of its full-bleed heroes', async () => {
    const documentId = await page([hero('full-bleed', 'At boot', { media: a })])

    await cleanupStrapi({ keepDatabase: true })
    await setupStrapi({ keepDatabase: true })

    for (const status of VERSIONS) {
      expect(await heroesOf(PAGE_UID, 'sections', documentId, status)).toEqual([
        { variant: 'full-bleed', title: 'At boot', media: null, background: a },
      ])
    }
  })
})
