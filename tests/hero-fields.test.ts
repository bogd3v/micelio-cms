import { describe, it, expect, beforeAll, afterAll } from '@jest/globals'
import { setupStrapi, cleanupStrapi } from './strapi'
import { createImage } from './helpers/response-fields-seed-base'
import { defaultSiteRelation } from '../src/utils/default-site'

// `section.hero` gains `badge` (`section.hero-badge`: `text` and the core's `micelio.icon`),
// `background` (one image or video) and `height` (`s`, `m`, `l`, `full`; default `m`), next to
// `media`, which keeps its meaning (#460, first pull request). Nothing moves: no migration, and a
// hero stored before reads no badge and no background.

const PAGE_UID = 'api::page.page'

type Data = Record<string, unknown>

describe('the fields of section.hero added by #460', () => {
  const pages = () =>
    strapi.documents(PAGE_UID) as unknown as {
      create(params: Data): Promise<{ documentId: string }>
      findOne(params: Data): Promise<{ sections: Data[] } | null>
    }
  let count = 0
  const save = async (hero: Data, status: 'draft' | 'published' = 'published') => {
    count += 1
    const slug = `hero-fields-${count}`
    return pages().create({
      status,
      data: {
        title: slug,
        slug,
        site: await defaultSiteRelation(strapi),
        sections: [{ __component: 'section.hero', variant: 'full-bleed', title: 'Hero', ...hero }],
      },
    })
  }
  const heroOf = async (documentId: string) => {
    const page = await pages().findOne({
      documentId,
      status: 'published',
      populate: {
        sections: { on: { 'section.hero': { populate: ['badge', 'media', 'background'] } } },
      },
    })
    return page?.sections[0] as Data
  }

  beforeAll(async () => {
    await setupStrapi()
  })

  afterAll(async () => {
    await cleanupStrapi()
  })

  it('a hero stores badge, background and height next to media', async () => {
    const media = await createImage('hero-media.png')
    const background = await createImage('hero-background.png')
    const { documentId } = await save({
      media,
      background,
      height: 'full',
      badge: { text: 'v0.7 released', icon: 'rocket' },
    })
    const hero = await heroOf(documentId)
    expect(hero).toMatchObject({
      variant: 'full-bleed',
      height: 'full',
      badge: { text: 'v0.7 released', icon: 'rocket' },
      media: { id: media, name: 'hero-media.png' },
      background: { id: background, name: 'hero-background.png' },
    })
  })

  it('saves a hero without the new fields: height m, no badge, no background', async () => {
    const media = await createImage('hero-media-only.png')
    const hero = await heroOf((await save({ media })).documentId)
    expect(hero).toMatchObject({ height: 'm', media: { id: media } })
    expect(hero.badge ?? null).toBeNull()
    expect(hero.background ?? null).toBeNull()
  })

  it('saves a badge with no icon', async () => {
    const hero = await heroOf((await save({ badge: { text: 'New' } })).documentId)
    expect(hero.badge).toMatchObject({ text: 'New' })
    expect((hero.badge as Data).icon ?? null).toBeNull()
  })

  it('refuses a height outside s, m, l and full', async () => {
    await expect(save({ height: 'xl' }, 'draft')).rejects.toMatchObject({
      name: 'ValidationError',
    })
  })

  it('refuses a badge icon that is not a name of the catalogue', async () => {
    await expect(
      save({ badge: { text: 'New', icon: 'not-an-icon-of-the-catalogue' } }, 'draft')
    ).rejects.toMatchObject({
      name: 'ValidationError',
      details: { code: 'iconInvalid', field: 'icon', path: 'sections.0.badge.icon' },
    })
  })
})
