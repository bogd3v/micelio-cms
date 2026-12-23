import { describe, it, expect, beforeAll, afterAll } from '@jest/globals'
import request from 'supertest'
import { setupStrapi, cleanupStrapi } from './strapi'
import { createImage } from './helpers/response-fields-seed-base'
import { defaultSiteRelation } from '../src/utils/default-site'
import { elementAt } from './helpers/elements'
import { PAGE_POPULATE } from './helpers/frontend-queries'
import type { Answer } from './helpers/typed-reads'

// `section.cta` gains `media`, one optional image, next to its other fields, which stay as they are
// (#470, first pull request). Nothing moves: no migration, and a block stored before reads `null`.

const PAGE_UID = 'api::page.page'
const FRONTEND_KEY = 'cta-media-frontend-token-0123456789abcdef'

type Data = Record<string, unknown>

interface Documents {
  create(params: Data): Promise<{ documentId: string }>
  findOne(params: Data): Promise<{ sections: Data[] } | null>
}

const OLD = {
  variant: 'card',
  title: 'Join us',
  text: 'Call text',
  primaryLink: { label: 'Go', url: '/a' },
  secondaryLink: { label: 'Other', url: '/b' },
}
/** The query of a frontend that reads the image. */
const WITH_MEDIA = {
  sections: {
    on: {
      'section.cta': {
        populate: {
          primaryLink: true,
          secondaryLink: true,
          media: { fields: ['url', 'alternativeText', 'width', 'height', 'mime'] },
        },
      },
    },
  },
}

describe('the media of section.cta added by #470', () => {
  const documents = () => strapi.documents(PAGE_UID) as unknown as Documents
  const savedEnv = { ...process.env }
  let image: number

  const save = async (slug: string, fields: Data, status: 'draft' | 'published' = 'published') => {
    const site = await defaultSiteRelation(strapi)
    const sections = [{ __component: 'section.cta', ...OLD, ...fields }]
    const data = { title: slug, slug, site, sections }
    return (await documents().create({ status, data })).documentId
  }
  /** The block of a published page, as the content API answers `populate` to the frontend. */
  const served = async (slug: string, populate: unknown) => {
    const res: Answer<{ data: { sections: Data[] }[] }> = await request(strapi.server.httpServer)
      .get('/api/pages')
      .set('Authorization', `Bearer ${FRONTEND_KEY}`)
      .query({ filters: { slug: { $eq: slug } }, populate })
      .expect(200)
    return elementAt(elementAt(res.body.data, 0).sections, 0)
  }

  beforeAll(async () => {
    process.env.FRONTEND_API_TOKEN = FRONTEND_KEY
    // The default limit, whatever the environment of the run sets.
    delete process.env.POPULATE_MAX_DEPTH
    await setupStrapi()
    image = await createImage('illustration.png')
  })

  afterAll(async () => {
    await cleanupStrapi()
    process.env = { ...savedEnv }
  })

  it('a cta stores an optional image, and one without it is served as before', async () => {
    const draft = await documents().findOne({
      documentId: await save('cta-draft', { media: image }, 'draft'),
      status: 'draft',
      populate: WITH_MEDIA,
    })
    expect(elementAt(draft!.sections, 0)).toMatchObject({ ...OLD, media: { id: image } })

    await save('cta-with', { media: image })
    expect(await served('cta-with', WITH_MEDIA)).toMatchObject({
      ...OLD,
      media: {
        url: '/uploads/illustration.png',
        alternativeText: 'Alt of illustration.png',
        width: 640,
        height: 480,
        mime: 'image/png',
      },
    })

    await save('cta-without', {})
    expect(await served('cta-without', WITH_MEDIA)).toMatchObject({ ...OLD, media: null })

    // The query the frontend sends today: the same keys as before, with an image or without one.
    for (const slug of ['cta-with', 'cta-without']) {
      const section = await served(slug, PAGE_POPULATE)
      expect(section).toMatchObject(OLD)
      expect(Object.keys(section).sort()).toEqual([
        '__component',
        'align',
        'anchor',
        'blockId',
        'eyebrow',
        'group',
        'iconStyle',
        'id',
        'primaryLink',
        'secondaryLink',
        'text',
        'title',
        'tone',
        'variant',
      ])
    }
  })

  it('declares one image, not required', () => {
    const { attributes } = strapi.components['section.cta']
    expect(attributes.media).toEqual({
      type: 'media',
      multiple: false,
      allowedTypes: ['images'],
    })
  })
})
