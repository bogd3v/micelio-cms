import { describe, it, expect, beforeAll, afterAll } from '@jest/globals'
import request from 'supertest'
import { setupStrapi, cleanupStrapi } from './strapi'
import { setRolePermissions } from './helpers/permissions'
import type { ApiDocument } from './helpers/api-types'
import { defaultSiteRelation } from '../src/utils/default-site'
import {
  adminRoles,
  adminUsers,
  jwt,
  rowsOf,
  serviceOf,
  users,
  type AdminLogin,
  type Answer,
} from './helpers/typed-reads'

// Issue #53: `?status=draft` on the content API is only for editors. Before
// the restriction, any caller with `find`/`findOne` (Public included) read
// drafts, directly or through populated relations.

const ARTICLE_UID = 'api::article.article'
const READ = ['find', 'findOne']
const RELATED = ['category', 'author', 'tag']

describe('Article drafts are only for editors', () => {
  let edited: { documentId: string }
  let neverPublished: { documentId: string }
  const jwts = { authenticated: '', editor: '' }
  const tokens: Record<string, string> = {}

  const http = () => request(strapi.server.httpServer)
  const titles = (res: Answer<{ data?: ApiDocument[] }>) =>
    (res.body.data ?? []).map((entry) => entry.title).sort()

  async function createUser(username: string, roleId: number): Promise<string> {
    const user = await users().add({
      username,
      email: `${username}@example.com`,
      password: 'Password123!',
      provider: 'local',
      confirmed: true,
      role: roleId,
    })
    return jwt().issue({ id: user.id })
  }

  beforeAll(async () => {
    await setupStrapi()

    // The Editor role and its read permissions come from the bootstrap
    // migration (src/migrations/editor-role.ts), not from this test.
    const roleId = async (type: string) =>
      (await rowsOf<{ id: number }>('plugin::users-permissions.role').findOne({ where: { type } }))!
        .id
    const [editorRoleId, authenticatedRoleId] = await Promise.all([
      roleId('editor'),
      roleId('authenticated'),
    ])

    for (const roleType of ['public', 'authenticated']) {
      for (const type of ['article', ...RELATED]) await setRolePermissions(roleType, type, READ)
    }

    const site = await defaultSiteRelation(strapi)
    const [category, author, tag] = await Promise.all([
      strapi
        .documents('plugin::micelio.category')
        .create({ data: { name: 'Cat', slug: 'cat', site } }),
      strapi.documents('api::author.author').create({ data: { name: 'Ana' } }),
      strapi.documents('plugin::micelio.tag').create({ data: { name: 'Tag', slug: 'tag', site } }),
    ])
    const relations = {
      category: category.documentId,
      author: author.documentId,
      tags: [tag.documentId],
    }

    const draft = await strapi.documents(ARTICLE_UID).create({
      data: { title: 'Published title', description: 'd', ...relations },
    })
    edited = await strapi.documents(ARTICLE_UID).publish({ documentId: draft.documentId })
    // An unpublished change on top of the published version.
    await strapi.documents(ARTICLE_UID).update({
      documentId: draft.documentId,
      data: { title: 'Unpublished edit' },
    })
    neverPublished = await strapi.documents(ARTICLE_UID).create({
      data: { title: 'Never published', description: 'd', ...relations },
    })

    jwts.authenticated = await createUser('reader', authenticatedRoleId)
    jwts.editor = await createUser('editor', editorRoleId)

    const apiTokens = serviceOf<{ create(token: object): Promise<{ accessKey: string }> }>(
      'admin::api-token'
    )
    for (const type of ['read-only', 'full-access']) {
      tokens[type] = (await apiTokens.create({ name: type, type, lifespan: null })).accessKey
    }
  })

  afterAll(async () => {
    await cleanupStrapi()
  })

  const forbidden: Record<string, () => Record<string, string>> = {
    Public: () => ({}),
    Authenticated: () => ({ Authorization: `Bearer ${jwts.authenticated}` }),
    'read-only API token': () => ({ Authorization: `Bearer ${tokens['read-only']}` }),
    'full-access API token': () => ({ Authorization: `Bearer ${tokens['full-access']}` }),
  }
  const asEditor = () => ({ Authorization: `Bearer ${jwts.editor}` })

  describe.each(Object.entries(forbidden))('%s', (_caller, headers) => {
    it('gets 403 listing articles with status=draft', async () => {
      const res: Answer<{ data: unknown }> = await http()
        .get('/api/articles?status=draft')
        .set(headers())
      expect(res.status).toBe(403)
      expect(res.body.data).toBeNull()
    })

    it('gets 403 reading one article with status=draft', async () => {
      for (const { documentId } of [edited, neverPublished]) {
        const res = await http().get(`/api/articles/${documentId}?status=draft`).set(headers())
        expect(res.status).toBe(403)
      }
    })

    it('still reads published articles', async () => {
      for (const query of ['', '?status=published']) {
        const res = await http().get(`/api/articles${query}`).set(headers())
        expect(res.status).toBe(200)
        expect(titles(res)).toEqual(['Published title'])
      }
    })
  })

  it.each(['categories', 'authors', 'tags'])(
    'Public gets 403 populating %s.articles with status=draft',
    async (path) => {
      const res = await http().get(`/api/${path}?populate=articles&status=draft`)
      expect(res.status).toBe(403)
    }
  )

  it('rejects status sent as an array', async () => {
    const res = await http().get('/api/articles?status[0]=draft')
    expect(res.status).not.toBe(200)
    expect(JSON.stringify(res.body)).not.toContain('Unpublished edit')
  })

  it('Editor lists drafts, never published and edited ones', async () => {
    const res = await http().get('/api/articles?status=draft').set(asEditor()).expect(200)
    expect(titles(res)).toEqual(['Never published', 'Unpublished edit'])
  })

  it('Editor reads the draft of an article with unpublished changes', async () => {
    const res: Answer<{ data: ApiDocument & { publishedAt: string | null } }> = await http()
      .get(`/api/articles/${edited.documentId}?status=draft`)
      .set(asEditor())
      .expect(200)
    expect(res.body.data.title).toBe('Unpublished edit')
    expect(res.body.data.publishedAt).toBeNull()
  })

  it('Editor reads drafts through populated relations', async () => {
    const res: Answer<{ data: { articles?: ApiDocument[] }[] }> = await http()
      .get('/api/categories?populate=articles&status=draft')
      .set(asEditor())
      .expect(200)
    const articles = res.body.data.flatMap((entry) => entry.articles ?? [])
    expect(articles.map((a) => a.title).sort()).toEqual(['Never published', 'Unpublished edit'])
  })

  it('Editor without status still gets the published version', async () => {
    const res = await http().get('/api/articles').set(asEditor()).expect(200)
    expect(titles(res)).toEqual(['Published title'])
  })

  it('the admin panel (content-manager) still reads drafts', async () => {
    const superAdmin = (await adminRoles().getSuperAdmin())!
    await adminUsers().create({
      email: 'admin@example.com',
      firstname: 'Admin',
      password: 'Password123!',
      isActive: true,
      registrationToken: null,
      roles: [superAdmin.id],
    })
    const login: Answer<AdminLogin> = await http()
      .post('/admin/login')
      .send({ email: 'admin@example.com', password: 'Password123!' })
      .expect(200)

    const res: Answer<{ data: ApiDocument }> = await http()
      .get(`/content-manager/collection-types/${ARTICLE_UID}/${edited.documentId}`)
      .set({ Authorization: `Bearer ${login.body.data.token}` })
      .expect(200)
    expect(res.body.data.title).toBe('Unpublished edit')
  })

  it('server-side code outside a request still reads drafts', async () => {
    const drafts = await strapi.documents(ARTICLE_UID).findMany({ status: 'draft' })
    expect(drafts.map((a) => a.title).sort()).toEqual(['Never published', 'Unpublished edit'])
  })
})
