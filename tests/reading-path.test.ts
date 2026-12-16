import { describe, it, expect, beforeAll, afterAll } from '@jest/globals'
import request from 'supertest'
import { setupStrapi, cleanupStrapi } from './strapi'
import { setPublicPermissions } from './helpers/permissions'
import { createBogdevCategories } from './helpers/bogdev-categories'
import type { ApiDocument } from './helpers/api-types'
import { elementAt, present } from './helpers/elements'
import { adminContentTypes, locales as i18nLocales, type Answer } from './helpers/typed-reads'

const ARTICLE_UID = 'api::article.article'
const CATEGORY_UID = 'plugin::micelio.category'

type PathEntry = ApiDocument & { pathOrder: number | null }

describe('Reading path (article.pathOrder)', () => {
  const readingPath = async (slug: string): Promise<Answer<{ data: PathEntry[] }>> =>
    await request(strapi.server.httpServer)
      .get('/api/articles')
      .query({
        filters: { category: { slug: { $eq: slug } }, pathOrder: { $notNull: true } },
        sort: 'pathOrder:asc',
      })
      .expect(200)

  async function article(
    title: string,
    category: { documentId: string } | null,
    { publish = true, ...fields }: { pathOrder?: number; publish?: boolean } = {}
  ) {
    const draft = await strapi.documents(ARTICLE_UID).create({
      data: { title, category: present(category?.documentId, 'category'), ...fields },
    })
    if (publish) await strapi.documents(ARTICLE_UID).publish({ documentId: draft.documentId })
    return draft
  }

  beforeAll(async () => {
    await setupStrapi()
    await setPublicPermissions('article', ['find', 'findOne'])
    // Filtering through a relation needs read access to its target.
    await setPublicPermissions('category', ['find'])

    // BogDev's redesign categories, by slug.
    await createBogdevCategories()
    const bySlug = (slug: string) => strapi.documents(CATEGORY_UID).findFirst({ filters: { slug } })
    const [privacidad, ia] = await Promise.all([bySlug('privacidad'), bySlug('ia')])

    // Created out of order so the result can't come from insertion order.
    await article('Third step', privacidad, { pathOrder: 3 })
    await article('First step', privacidad, { pathOrder: 1 })
    await article('Off the path', privacidad)
    await article('Second step', privacidad, { pathOrder: 2 })
    await article('Draft step', privacidad, { pathOrder: 4, publish: false })
    await article('Other category', ia, { pathOrder: 1 })
  })

  afterAll(async () => {
    await cleanupStrapi()
  })

  it('returns the published articles of the category on the path, in pathOrder', async () => {
    const res = await readingPath('privacidad')

    expect(res.body.data.map((entry) => entry.title)).toEqual([
      'First step',
      'Second step',
      'Third step',
    ])
    expect(res.body.data.map((entry) => entry.pathOrder)).toEqual([1, 2, 3])
  })

  it('leaves articles without pathOrder out of the path', async () => {
    const res: Answer<{ data: PathEntry[] }> = await request(strapi.server.httpServer)
      .get('/api/articles')
      .query({ filters: { category: { slug: { $eq: 'privacidad' } } } })
      .expect(200)

    const offPath = res.body.data.find((entry) => entry.title === 'Off the path')
    expect(offPath?.pathOrder).toBeNull()
    expect((await readingPath('privacidad')).body.data).not.toContainEqual(
      expect.objectContaining({ title: 'Off the path' })
    )
  })

  it('keeps each category on its own path', async () => {
    const res = await readingPath('ia')
    expect(res.body.data.map((entry) => entry.title)).toEqual(['Other category'])
  })

  it('shares pathOrder across locales', async () => {
    const locales = i18nLocales()
    if (!(await locales.findByCode('es'))) {
      await locales.create({ code: 'es', name: 'Spanish (es)' })
    }

    const found = await strapi.documents(ARTICLE_UID).findMany({
      filters: { title: 'First step' },
    })
    const first = elementAt(found, 0)
    const localized = await strapi.documents(ARTICLE_UID).update({
      documentId: first.documentId,
      locale: 'es',
      data: { title: 'Primer paso' },
    })

    expect(localized?.pathOrder).toBe(1)
  })

  it('describes the field in the admin', async () => {
    const { metadatas } = await adminContentTypes().findConfiguration<'pathOrder'>({
      uid: ARTICLE_UID,
    })

    expect(metadatas.pathOrder.edit.description).toMatch(/ruta de lectura/)
  })
})
