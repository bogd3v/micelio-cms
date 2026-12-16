import { describe, it, expect, beforeAll, afterAll } from '@jest/globals'
import request from 'supertest'
import { setupStrapi, cleanupStrapi } from './strapi'
import { getPublicRole, setPublicPermissions } from './helpers/permissions'
import { grantPublicTagPermissions } from '../src/migrations/public-tag-permissions'
import type { ApiDocument } from './helpers/api-types'
import { defaultSiteRelation } from '../src/utils/default-site'
import { present } from './helpers/elements'
import { locales as i18nLocales, rowsOf, type Answer } from './helpers/typed-reads'

const ARTICLE_UID = 'api::article.article'
const TAG_UID = 'plugin::micelio.tag'

type Tag = { name: string; slug: string }
type TaggedArticle = ApiDocument & { tags: Tag[] }
type TagWithArticles = Tag & { articles: ApiDocument[] }

describe('Tags', () => {
  const articles: Record<'vue' | 'both' | 'untagged' | 'draft', string> = {
    vue: '',
    both: '',
    untagged: '',
    draft: '',
  }
  let vue: string

  const get = (path: string, query: Record<string, string | number>) =>
    request(strapi.server.httpServer).get(path).query(query)

  async function article(
    slug: string,
    { publish = true, ...fields }: { tags?: string[]; publish?: boolean } = {}
  ) {
    const draft = await strapi.documents(ARTICLE_UID).create({
      locale: 'es',
      data: { title: `Tags ${slug}`, slug: `tags-${slug}`, description: 'Resumen.', ...fields },
    })
    if (publish) {
      await strapi.documents(ARTICLE_UID).publish({ documentId: draft.documentId, locale: 'es' })
    }
    return draft.documentId
  }

  beforeAll(async () => {
    await setupStrapi()
    await setPublicPermissions('article', ['find', 'findOne'])
    const locales = i18nLocales()
    if (!(await locales.findByCode('es'))) {
      await locales.create({ code: 'es', name: 'Spanish (es)' })
    }

    // One tag in both languages: the slug is shared, the name is translated.
    const site = await defaultSiteRelation(strapi)
    vue = (
      await strapi
        .documents(TAG_UID)
        .create({ locale: 'es', data: { name: 'Vue', slug: 'vue', site } })
    ).documentId
    await strapi
      .documents(TAG_UID)
      .update({ documentId: vue, locale: 'en', data: { name: 'Vue', slug: 'vue' } })
    const privacy = (
      await strapi
        .documents(TAG_UID)
        .create({ locale: 'es', data: { name: 'Privacidad', slug: 'privacidad', site } })
    ).documentId

    articles.vue = await article('vue', { tags: [vue] })
    articles.both = await article('both', { tags: [vue, privacy] })
    articles.untagged = await article('untagged')
    articles.draft = await article('draft', { tags: [vue], publish: false })
  })

  afterAll(async () => {
    await cleanupStrapi()
  })

  it('grants the public role read access to tags on bootstrap, once', async () => {
    const role = await getPublicRole()
    const actions = await rowsOf<{ action: string }>(
      'plugin::users-permissions.permission'
    ).findMany({
      where: { role: role.id, action: { $startsWith: 'plugin::micelio.tag.' } },
    })
    expect(actions.map((permission) => permission.action).sort()).toEqual([
      'plugin::micelio.tag.find',
      'plugin::micelio.tag.findOne',
    ])
    expect(await grantPublicTagPermissions(strapi)).toBe(0)
  })

  it('filters articles by tag slug and populates their tags', async () => {
    const res: Answer<{ data: TaggedArticle[] }> = await get('/api/articles', {
      'filters[tags][slug][$eq]': 'vue',
      'populate[tags][fields][0]': 'name',
      'populate[tags][fields][1]': 'slug',
      locale: 'es',
    }).expect(200)

    const byId = Object.fromEntries(res.body.data.map((entry) => [entry.documentId, entry]))
    expect(Object.keys(byId).sort()).toEqual([articles.vue, articles.both].sort())
    expect(present(byId[articles.vue], 'vue article').tags).toEqual([
      expect.objectContaining({ name: 'Vue', slug: 'vue' }),
    ])
    expect(
      present(byId[articles.both], 'both article')
        .tags.map((tag) => tag.slug)
        .sort()
    ).toEqual(['privacidad', 'vue'])
  })

  it('lists the tags of a locale with only their published articles', async () => {
    const res: Answer<{ data: TagWithArticles[] }> = await get('/api/tags', {
      locale: 'es',
      'fields[0]': 'name',
      'fields[1]': 'slug',
      'pagination[pageSize]': 100,
      'populate[articles][fields][0]': 'id',
      'populate[articles][filters][locale][$eq]': 'es',
    }).expect(200)

    const bySlug = Object.fromEntries(res.body.data.map((tag) => [tag.slug, tag]))
    expect(Object.keys(bySlug).sort()).toEqual(['privacidad', 'vue'])
    expect(present(bySlug.vue, 'vue tag').name).toBe('Vue')
    expect(
      present(bySlug.vue, 'vue tag')
        .articles.map((entry) => entry.documentId)
        .sort()
    ).toEqual([articles.vue, articles.both].sort())
    expect(
      present(bySlug.privacidad, 'privacidad tag').articles.map((entry) => entry.documentId)
    ).toEqual([articles.both])
  })

  it('keeps the slug in every locale', async () => {
    const res: Answer<{ data: Tag[] }> = await get('/api/tags', { locale: 'en' }).expect(200)
    expect(res.body.data.map((tag) => tag.slug)).toEqual(['vue'])
  })
})
