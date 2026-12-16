import { describe, it, expect, beforeAll, afterAll } from '@jest/globals'
import request from 'supertest'
import { setupStrapi, cleanupStrapi } from './strapi'
import { setPublicPermissions } from './helpers/permissions'
import type { ApiDocument } from './helpers/api-types'
import { elementAt } from './helpers/elements'
import type { Answer } from './helpers/typed-reads'

// `shared.quote` gains `quote`, `author`, `role` and `sourceUrl` next to `title` and `body`, which
// stay as they are (#459, first pull request). Nothing moves: no migration, and a quote stored
// before reads `null` for each new field. `sourceUrl` takes the format of a testimonial's
// (`section.testimonial`), which Strapi checks on publish: an article's draft is not checked, and
// the About page has no draft, so every save of it is.

const ARTICLE_UID = 'api::article.article'
const ABOUT_UID = 'api::about.about'

type Data = Record<string, unknown>

interface Documents {
  create(params: Data): Promise<{ documentId: string }>
  update(params: Data): Promise<unknown>
  findOne(params: Data): Promise<{ blocks: Data[] } | null>
  findFirst(params?: Data): Promise<({ documentId: string } & { blocks: Data[] }) | null>
}

const QUOTE = {
  __component: 'shared.quote',
  title: 'Old author',
  body: 'Old text.',
  quote: 'Talk is cheap. Show me the code.',
  author: 'Linus Torvalds',
  role: 'Creator of Linux',
  sourceUrl: 'https://example.test/interview',
}

describe('the fields of shared.quote added by #459', () => {
  const documents = (uid: string) => strapi.documents(uid as never) as unknown as Documents
  let count = 0

  /** Creates an article whose only block is `quote`, in `status`. */
  const saveArticle = async (quote: Data, status: 'draft' | 'published') => {
    const slug = `quote-fields-${++count}`
    const { documentId } = await documents(ARTICLE_UID).create({
      status,
      data: { title: slug, slug, blocks: [quote] },
    })
    return documentId
  }
  const articleBlock = async (documentId: string, status: 'draft' | 'published') => {
    const article = await documents(ARTICLE_UID).findOne({
      documentId,
      status,
      populate: { blocks: true },
    })
    return elementAt(article!.blocks, 0)
  }
  /** Saves the About page with `quote` as its only block, creating it the first time. */
  const saveAbout = async (quote: Data) => {
    const about = await documents(ABOUT_UID).findFirst()
    const data = { title: 'About', blocks: [quote] }
    if (about) return documents(ABOUT_UID).update({ documentId: about.documentId, data })
    return documents(ABOUT_UID).create({ data })
  }
  const aboutBlock = async () => {
    const about = await documents(ABOUT_UID).findFirst({ populate: { blocks: true } })
    return elementAt(about!.blocks, 0)
  }

  beforeAll(async () => {
    await setupStrapi()
    await setPublicPermissions('article', ['find', 'findOne'])
  })

  afterAll(async () => {
    await cleanupStrapi()
  })

  it('a quote stores quote, author, role and sourceUrl next to title and body', async () => {
    for (const status of ['draft', 'published'] as const) {
      const documentId = await saveArticle(QUOTE, status)
      expect(await articleBlock(documentId, status)).toMatchObject(QUOTE)
    }
    await saveAbout(QUOTE)
    expect(await aboutBlock()).toMatchObject(QUOTE)

    // The public API returns the old fields as before, and the new ones next to them.
    const res: Answer<{ data: (ApiDocument & { blocks: Data[] })[] }> = await request(
      strapi.server.httpServer
    )
      .get('/api/articles')
      .query({ filters: { slug: { $eq: `quote-fields-${count}` } }, populate: { blocks: true } })
      .expect(200)
    expect(elementAt(elementAt(res.body.data, 0).blocks, 0)).toMatchObject(QUOTE)
  })

  it('a quote of the old shape saves as before and reads null in every new field', async () => {
    const old = { __component: 'shared.quote', title: 'Ana', body: 'Quoted text.' }
    const empty = { quote: null, author: null, role: null, sourceUrl: null }
    const documentId = await saveArticle(old, 'published')
    expect(await articleBlock(documentId, 'published')).toMatchObject({ ...old, ...empty })
    await saveAbout(old)
    expect(await aboutBlock()).toMatchObject({ ...old, ...empty })
  })

  it.each(['javascript:alert(1)', 'example.test/interview', '/interview', 'https://a b'])(
    'refuses to publish a quote whose sourceUrl is %j, and keeps it in a draft',
    async (sourceUrl) => {
      const quote = { ...QUOTE, sourceUrl }
      await expect(saveArticle(quote, 'published')).rejects.toMatchObject({
        name: 'ValidationError',
      })
      await expect(saveAbout(quote)).rejects.toMatchObject({ name: 'ValidationError' })
      const documentId = await saveArticle(quote, 'draft')
      expect(await articleBlock(documentId, 'draft')).toMatchObject({ sourceUrl })
    }
  )

  it('publishes a quote whose sourceUrl is http or https', async () => {
    for (const sourceUrl of ['http://example.test', 'https://example.test/a?b=1#c']) {
      const documentId = await saveArticle({ ...QUOTE, sourceUrl }, 'published')
      expect(await articleBlock(documentId, 'published')).toMatchObject({ sourceUrl })
    }
  })
})
