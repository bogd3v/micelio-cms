import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals'
import request from 'supertest'
import { setupStrapi, cleanupStrapi } from './strapi'
import { restrictThemeToSuperAdmin } from '../src/migrations/theme-permissions'
import { resetThemePickerCache } from '../src/utils/theme-picker-route'
import {
  BUILD_TOKEN_PERMISSIONS,
  FRONTEND_TOKEN_PERMISSIONS,
  PREVIEW_FRONTEND_TOKEN_PERMISSIONS,
} from '../src/migrations/api-tokens'
import { SITE_UID } from '@micelio/strapi-plugin-core/strapi-server'
import { startFakeRegistry, type FakeRegistry } from './helpers/fake-registry'
import {
  adminRoles,
  adminUsers,
  locales as i18nLocales,
  rowsOf,
  serviceOf,
  type AdminLogin,
  type Answer,
} from './helpers/typed-reads'

// Who may change the theme (micelio-cms#97 and #579, micelio ADR 0009, "Who may change the theme"):
// the Super Admin, and any role to which a Super Admin gave `plugin::micelio.themes.manage`. Editor
// and Author cannot until then, and an API token never can. The registry's picker is the Super
// Admin's only.

// The action of the alias route `GET /api/site-setting`, which the content API tokens hold.
const SITE_SETTING_ACTION = 'api::site-setting.site-setting'
const PASSWORD = 'Theme-access-1'
const UPDATE = 'plugin::content-manager.explorer.update'
const CREATE = 'plugin::content-manager.explorer.create'
const MANAGE = 'plugin::micelio.themes.manage'
const PIN = { themeId: 'alpha', themeVersion: '1.0.0', themeDigest: `sha256:${'1'.repeat(64)}` }
const FRONTEND_KEY = 'theme-access-frontend-0123456789abcdef0123456789'
const BUILD_KEY = 'theme-access-build-0123456789abcdef0123456789abcd'
/** The required fields of a site, which a clone must carry to pass validation. */
const REQUIRED = {
  slug: 'cloned-site',
  isDefault: false,
  defaultLocale: 'en',
  author: { name: 'Clone Author' },
  modules: {
    newsletter: false,
    comments: false,
    accounts: false,
    drafts: false,
    fediverse: false,
    search: false,
    support: false,
  },
}
const REQUIRED_FIELDS = [
  'slug',
  'isDefault',
  'defaultLocale',
  'author.name',
  ...Object.keys(REQUIRED.modules).map((key) => `modules.${key}`),
]
const OTHER = { themeId: 'beta', themeVersion: '0.3.0', themeDigest: `sha256:${'6'.repeat(64)}` }
const THEME_FIELDS = [
  'theme.themeId',
  'theme.themeVersion',
  'theme.themeDigest',
  'theme.defaultMode',
  'theme.displayFont',
]
const ACCENT_FIELDS = ['theme.accentOverrides.mode', 'theme.accentOverrides.color']
/** A theme with every field set. The accents are not in the order of their modes. */
const FULL = {
  ...PIN,
  defaultMode: 'dark',
  displayFont: 'fraunces',
  accentOverrides: [
    { mode: 'light', color: '#0a5f38' },
    { mode: 'dark', color: '#7fd1a5' },
  ],
}

/** The body of the routes of the theme and of the Content Manager, with the fields the suite reads. */
interface Reply {
  data: {
    before: Record<string, unknown>
    after: Record<string, unknown>
    indexAvailable: boolean
    themes: { id: string }[]
    update: { version: string }
    status: unknown
  }
  error: { message: string; details: unknown }
}

describe('Who may change the theme', () => {
  const http = () => request(strapi.server.httpServer)
  const permissions = () =>
    rowsOf<{ id: number; properties: { fields?: string[] } }>('admin::permission')
  const as = (token: string) => ({ Authorization: `Bearer ${token}` })
  let counter = 0
  let registry: FakeRegistry
  const saved = process.env.MICELIO_THEME_REGISTRY

  async function signInAs(code: string): Promise<string> {
    counter += 1
    const role = (await rowsOf<{ id: number }>('admin::role').findOne({ where: { code } }))!
    const email = `theme-${counter}@example.test`
    await adminUsers().create({
      email,
      password: PASSWORD,
      firstname: 'Theme',
      lastname: 'Tester',
      isActive: true,
      roles: [role.id],
    })
    const res: Answer<AdminLogin> = await http()
      .post('/admin/login')
      .send({ email, password: PASSWORD })
      .expect(200)
    return res.body.data.token ?? res.body.data.accessToken
  }
  /**
   * A user with a role the test creates now, after boot, with every field of the site settings (of
   * the theme, the ones in `themeFields`, and in `createThemeFields` for `create` when they differ)
   * and, with `canManage`, the themes permission.
   */
  async function signInWithNewRole({
    themeFields = THEME_FIELDS,
    canManage = false,
    locales = ['en'],
    createThemeFields = null as string[] | null,
  } = {}): Promise<string> {
    counter += 1
    const role = await adminRoles().create({
      name: `Late role ${counter}`,
      description: 'Created after boot',
    })
    await adminRoles().assignPermissions(role.id, [
      ...[
        { action: CREATE, fields: createThemeFields ?? themeFields },
        { action: UPDATE, fields: themeFields },
      ].map(({ action, fields }) => ({
        action,
        subject: SITE_UID,
        properties: { fields: ['name', ...REQUIRED_FIELDS, ...fields], locales },
        conditions: [],
      })),
      ...(canManage ? [{ action: MANAGE, subject: null, properties: {}, conditions: [] }] : []),
    ])
    const email = `theme-late-${counter}@example.test`
    await adminUsers().create({
      email,
      password: PASSWORD,
      firstname: 'Late',
      lastname: 'Role',
      isActive: true,
      roles: [role.id],
    })
    const res: Answer<AdminLogin> = await http()
      .post('/admin/login')
      .send({ email, password: PASSWORD })
      .expect(200)
    return res.body.data.token ?? res.body.data.accessToken
  }
  /** An admin API token owned by the Super Admin, allowed to update the whole site settings. */
  async function adminTokenWithUpdate(
    actions = [UPDATE],
    canManage = false,
    locales = ['en']
  ): Promise<string> {
    counter += 1
    const role = (await rowsOf<{ id: number }>('admin::role').findOne({
      where: { code: 'strapi-super-admin' },
    }))!
    const owner = await adminUsers().create({
      email: `theme-owner-${counter}@example.test`,
      password: PASSWORD,
      firstname: 'Token',
      lastname: 'Owner',
      isActive: true,
      roles: [role.id],
    })
    const created = await serviceOf<{
      create(token: object, owner: object): Promise<{ accessKey: string }>
    }>('admin::api-token-admin').create(
      {
        kind: 'admin',
        name: `theme-admin-token-${counter}`,
        description: 'Updates the site settings',
        lifespan: null,
        adminUserOwner: owner.id,
        adminPermissions: [
          ...actions.map((action) => ({
            action,
            subject: SITE_UID,
            properties: {
              fields: [
                'name',
                ...REQUIRED_FIELDS,
                'theme.themeId',
                'theme.themeVersion',
                'theme.themeDigest',
              ],
              locales,
            },
            conditions: [],
          })),
          ...(canManage ? [{ action: MANAGE, subject: null, properties: {}, conditions: [] }] : []),
        ],
      },
      owner
    )
    return created.accessKey
  }

  const documentId = async () =>
    (
      (await strapi.db.query(SITE_UID).findOne({ where: { locale: 'en' } })) as {
        documentId: string
      }
    ).documentId
  /** Deletes the site settings a clone left behind, so the other tests keep a single document. */
  const dropClones = async (keep: string) => {
    await strapi.db.query(SITE_UID).deleteMany({ where: { documentId: { $ne: keep } } })
  }
  const settings = () =>
    strapi.db.query(SITE_UID).findOne({ where: { locale: 'en' }, populate: ['theme'] }) as Promise<{
      name: string
      theme: Record<string, unknown> | null
    }>
  /** The stored theme with its accents, row ids included. */
  const storedTheme = async () =>
    (
      (await strapi.db.query(SITE_UID).findOne({
        where: { locale: 'en' },
        populate: { theme: { populate: ['accentOverrides'] } },
      })) as { theme: Record<string, unknown> & { accentOverrides: Record<string, unknown>[] } }
    ).theme
  /** Stores a theme outside a request, where the guard does not look. */
  const storeTheme = async (theme: Record<string, unknown>) =>
    documents().update({ documentId: await documentId(), locale: 'en', data: { theme } })
  const documents = () =>
    strapi.documents(SITE_UID as never) as unknown as { update(params: object): Promise<unknown> }
  /** The Content Manager route of the default site's entry, in English. */
  const siteEntry = async () =>
    `/content-manager/collection-types/${SITE_UID}/${await documentId()}?locale=en`
  const saveAs = async (code: string, data: Record<string, unknown>) => {
    const token = await signInAs(code)
    return http()
      .put(await siteEntry())
      .set(as(token))
      .send(data)
  }
  const siteWrites = (code: string) =>
    permissions().findMany({
      where: { subject: SITE_UID, action: { $in: [CREATE, UPDATE] }, role: { code } },
    }) as Promise<{ properties: { fields?: string[] } }[]>

  beforeAll(async () => {
    registry = await startFakeRegistry()
    process.env.MICELIO_THEME_REGISTRY = registry.address
    process.env.FRONTEND_API_TOKEN = FRONTEND_KEY
    process.env.BUILD_API_TOKEN = BUILD_KEY
    await setupStrapi()
  })
  afterAll(async () => {
    await cleanupStrapi()
    await registry.close()
    delete process.env.FRONTEND_API_TOKEN
    delete process.env.BUILD_API_TOKEN
    if (saved === undefined) delete process.env.MICELIO_THEME_REGISTRY
    else process.env.MICELIO_THEME_REGISTRY = saved
  })
  beforeEach(async () => {
    resetThemePickerCache()
    await strapi.documents(SITE_UID).update({
      documentId: await documentId(),
      locale: 'en',
      data: { theme: PIN } as never,
    })
  })

  describe('the content', () => {
    it('only a Super Admin changes the theme of the site', async () => {
      // The Super Admin saves the theme on the Site entry.
      const changed = await saveAs('strapi-super-admin', { theme: OTHER })
      expect(changed.status).toBe(200)
      expect((await settings()).theme).toMatchObject(OTHER)

      // Everybody else's save goes through without it: Editor, Author and a role created after boot.
      await documents().update({
        documentId: await documentId(),
        locale: 'en',
        data: { theme: PIN },
      })
      const lateRole = await signInWithNewRole()
      for (const [who, token] of [
        ['strapi-editor', await signInAs('strapi-editor')],
        ['strapi-author', await signInAs('strapi-author')],
        ['a late role', lateRole],
      ] as const) {
        const res = await http()
          .put(await siteEntry())
          .set(as(token))
          .send({ name: `Edited by ${who}`, theme: OTHER })
        expect([who, res.status < 500]).toEqual([who, true])
        expect([who, (await settings()).theme]).toEqual([who, expect.objectContaining(PIN)])
      }

      // An admin API token is refused, and the content API tokens cannot write the site at all.
      const adminToken = await http()
        .put(await siteEntry())
        .set(as(await adminTokenWithUpdate()))
        .send({ theme: OTHER })
      expect(adminToken.status).toBe(403)
      for (const key of [FRONTEND_KEY, BUILD_KEY]) {
        const res = await http()
          .put(`/api/micelio/sites/${await documentId()}`)
          .set(as(key))
          .send({ data: { theme: OTHER } })
        expect([403, 404, 405]).toContain(res.status)
      }
      expect((await settings()).theme).toMatchObject(PIN)
    })

    it('lets the Super Admin change the theme', async () => {
      const res = await saveAs('strapi-super-admin', { theme: OTHER })
      expect(res.status).toBe(200)
      expect((await settings()).theme).toMatchObject(OTHER)
    })

    it.each(['strapi-editor', 'strapi-author'])(
      'keeps the theme as it was when %s saves it',
      async (code) => {
        // Strapi gives a role no locale of a localised type until an admin does, and Author the
        // condition `admin::is-creator`, which no single type satisfies: give the role `en`, no
        // condition and the theme fields, the way an instance had them before this migration. The
        // write-time guard holds on its own, then the migration takes the fields out of the role.
        const rows = (await siteWrites(code)) as { id: number; properties: { fields: string[] } }[]
        const restricted = rows.map((row) => row.properties.fields)
        for (const row of rows) {
          await permissions().update({
            where: { id: row.id },
            data: {
              conditions: [],
              properties: {
                locales: ['en'],
                fields: [
                  ...row.properties.fields,
                  'theme.themeId',
                  'theme.themeVersion',
                  'theme.themeDigest',
                ],
              },
            },
          })
        }
        const guarded = await saveAs(code, { name: `Guarded ${code}`, theme: OTHER })
        expect(guarded.status).toBe(403)
        expect((await settings()).theme).toMatchObject(PIN)

        await restrictThemeToSuperAdmin(strapi)
        const res = await saveAs(code, { name: `Edited by ${code}`, theme: OTHER })
        expect(res.status).toBe(200)
        const after = await settings()
        expect(after.name).toBe(`Edited by ${code}`)
        expect(after.theme).toMatchObject(PIN)
        expect((await siteWrites(code)).map((row) => row.properties.fields)).toEqual(restricted)
      }
    )

    it('keeps the theme as it was when a role created after boot, with the theme fields, saves it', async () => {
      const token = await signInWithNewRole()
      const before = await settings()
      const res = await http()
        .put(await siteEntry())
        .set(as(token))
        .send({ name: 'Edited by a late role', theme: OTHER })
      expect(res.status).toBe(403)
      const after = await settings()
      expect(after.name).toBe(before.name)
      expect(after.theme).toMatchObject(PIN)
    })

    it('does not let a role created after boot clone the site settings with another theme', async () => {
      const token = await signInWithNewRole()
      const source = await documentId()
      const before = await strapi.db.query(SITE_UID).count({})
      const res = await http()
        .post(`/content-manager/collection-types/${SITE_UID}/clone/${source}?locale=en`)
        .set(as(token))
        .send({ name: 'Cloned by a late role', ...REQUIRED, theme: OTHER })
      expect(res.status).toBe(403)
      const rows = (await strapi.db.query(SITE_UID).findMany({ populate: ['theme'] })) as {
        theme: { themeId: string | null } | null
      }[]
      await dropClones(source)
      expect(rows.some((row) => row.theme?.themeId === OTHER.themeId)).toBe(false)
      expect(rows.length).toBe(before)
    })

    it('a role with the themes permission activates and reverts a theme, and the site holds it', async () => {
      // The frontend of the site: `alpha` is the active theme, and the registry offers `beta`.
      const answers: Record<string, unknown> = {
        '/api/theme/status': {
          active: {
            id: PIN.themeId,
            version: PIN.themeVersion,
            digest: 'active',
            packageDigest: PIN.themeDigest,
          },
          available: { builtIn: [] },
        },
        '/api/theme/catalogue': {
          installed: [],
          registry: [
            {
              id: OTHER.themeId,
              versions: [{ version: OTHER.themeVersion, digest: OTHER.themeDigest, runs: true }],
            },
          ],
        },
      }
      const frontend = createServer((req, res) => {
        const answer = answers[req.url ?? '']
        res.statusCode = answer ? 200 : 404
        res.setHeader('content-type', 'application/json')
        res.end(JSON.stringify(answer ?? {}))
      })
      await new Promise<void>((resolve) => {
        frontend.listen(0, '127.0.0.1', resolve)
      })
      const site = (await strapi.db.query(SITE_UID).findOne({ where: { locale: 'en' } })) as {
        url: string | null
      }
      const storeUrl = async (url: string | null) =>
        documents().update({ documentId: await documentId(), locale: 'en', data: { url } })
      try {
        await storeUrl(`http://127.0.0.1:${(frontend.address() as AddressInfo).port}`)
        // The state of every role after a boot: no theme field of the site, the permission only.
        const token = await signInWithNewRole({ themeFields: [], canManage: true })
        const activated: Answer<Reply> = await http()
          .post('/micelio/themes/activate')
          .set(as(token))
          .send({ id: OTHER.themeId, version: OTHER.themeVersion })
        expect(activated.status).toBe(200)
        expect(activated.body.data).toMatchObject({ before: PIN, after: OTHER })
        expect((await settings()).theme).toMatchObject(activated.body.data.after)

        const reverted: Answer<Reply> = await http()
          .post('/micelio/themes/revert')
          .set(as(token))
          .send({})
        expect(reverted.status).toBe(200)
        expect(reverted.body.data).toMatchObject({ before: OTHER, after: PIN })
        expect((await settings()).theme).toMatchObject(reverted.body.data.after)
      } finally {
        await storeUrl(site.url)
        await new Promise((resolve) => {
          frontend.close(resolve)
        })
      }
    })

    it('a role with the themes permission changes the theme in the Content Manager', async () => {
      const token = await signInWithNewRole({ canManage: true })
      const res = await http()
        .put(await siteEntry())
        .set(as(token))
        .send({ name: 'Edited with the permission', theme: OTHER })
      expect(res.status).toBe(200)
      const after = await settings()
      expect(after.name).toBe('Edited with the permission')
      expect(after.theme).toMatchObject(OTHER)
    })

    // The core refuses a change of the pin first, with its code; the host refuses the other fields.
    it('refuses a save of the Content Manager that would change the theme without the permission, and stores nothing', async () => {
      await storeTheme(FULL)
      const token = await signInWithNewRole({ themeFields: [...THEME_FIELDS, ...ACCENT_FIELDS] })
      const source = await documentId()
      const before = await settings()
      const count = await strapi.db.query(SITE_UID).count({})
      const collection = `/content-manager/collection-types/${SITE_UID}`
      const stored = await storedTheme()
      const saves: [string, () => ReturnType<ReturnType<typeof http>['put']>, unknown][] = []
      const update = () => http().put(`${collection}/${source}?locale=en`)
      const create = () => http().post(`${collection}?locale=en`)
      const clone = () => http().post(`${collection}/clone/${source}?locale=en`)
      for (const [what, theme] of [
        ['another theme', OTHER],
        ['no theme', null],
        ['another accent', { ...FULL, accentOverrides: [{ mode: 'dark', color: '#ffffff' }] }],
        ['no accents', { ...FULL, accentOverrides: [] }],
        ['an emptied field', { ...stored, displayFont: null }],
      ] as const) {
        saves.push([`update, ${what}`, update, theme], [`clone, ${what}`, clone, theme])
      }
      // A new row is written from what is sent, so a field left out would be emptied.
      saves.push(['update, the pin only', update, PIN])
      // A new site has no theme, so only a theme is a change.
      saves.push(['create, another theme', create, OTHER])

      for (const [what, save, theme] of saves) {
        const res: Answer<Reply> = await save()
          .set(as(token))
          // The default site refuses `isDefault: false`, which a new site carries.
          .send({ ...(what.startsWith('update') ? {} : REQUIRED), name: 'Not stored', theme })
        expect([what, res.status]).toEqual([what, 403])
        expect(res.body).toEqual({
          data: null,
          error: {
            status: 403,
            name: 'PolicyError',
            message: expect.stringContaining(MANAGE),
            details: expect.anything(),
          },
        })
        expect([{}, { code: 'themesForbidden' }]).toContainEqual(res.body.error.details)
        expect([what, await strapi.db.query(SITE_UID).count({})]).toEqual([what, count])
        expect([what, await settings()]).toEqual([what, before])
        expect([what, await storedTheme()]).toEqual([what, stored])
      }
    })

    it('saves the other fields for a role without the permission that sends the stored theme back', async () => {
      await storeTheme(FULL)
      const stored = await storedTheme()
      const withoutIds = {
        ...stored,
        id: undefined, // not in the JSON that is sent
        accentOverrides: stored.accentOverrides.map(({ mode, color }) => ({ mode, color })),
      }
      const every = await signInWithNewRole({ themeFields: [...THEME_FIELDS, ...ACCENT_FIELDS] })
      const some = await signInWithNewRole({
        themeFields: ['theme.themeId', ...ACCENT_FIELDS],
      })
      for (const [what, token, theme] of [
        ['as the API answers it', every, stored],
        [
          // The admin's form adds a key to each item of a list.
          'as the form sends it',
          every,
          {
            ...stored,
            accentOverrides: stored.accentOverrides.map((item, index) => ({
              ...item,
              __temp_key__: `a${index}`,
            })),
          },
        ],
        // The Customize page sends no row ids, and the accents by mode.
        [
          'as the Customize page sends it',
          every,
          { ...withoutIds, accentOverrides: [...withoutIds.accentOverrides].reverse() },
        ],
        ['a part of the stored row', every, { id: stored.id, themeId: FULL.themeId }],
        // Strapi drops the fields this role may not write before the guard sees them.
        ['by a role with some of its fields', some, withoutIds],
      ] as const) {
        const res = await http()
          .put(await siteEntry())
          .set(as(token))
          .send({ name: `Saved ${what}`, theme })
        expect([what, res.status]).toEqual([what, 200])
        expect((await settings()).name).toBe(`Saved ${what}`)
        expect([what, await storedTheme()]).toEqual([what, stored])
      }

      // An empty field equals an absent one, and a site with no theme has nothing to lose.
      await storeTheme(PIN)
      const empty = { ...PIN, defaultMode: '', displayFont: null, accentOverrides: [] }
      const res = await http()
        .put(await siteEntry())
        .set(as(every))
        .send({ name: 'Saved with empty fields', theme: empty })
      expect(res.status).toBe(200)
      expect((await settings()).theme).toMatchObject(PIN)

      const source = await documentId()
      const created = await http()
        .post(`/content-manager/collection-types/${SITE_UID}?locale=en`)
        .set(as(every))
        .send({ ...REQUIRED, name: 'Created without a theme', theme: null })
      await dropClones(source)
      expect(created.status).toBe(201)
    })

    it.each([
      ['without the permission', false],
      ['with the permission', true],
    ])(
      'a clone by a role %s that may not write the theme fields keeps the theme of its source',
      async (_who, canManage) => {
        await storeTheme(FULL)
        // Strapi sends an empty value for each field the role may not write: nobody sent those.
        const token = await signInWithNewRole({ themeFields: [], canManage })
        const source = await documentId()
        const res = await http()
          .post(`/content-manager/collection-types/${SITE_UID}/clone/${source}?locale=en`)
          .set(as(token))
          .send({ ...REQUIRED, name: 'Cloned without the theme fields', theme: OTHER })
        const cloned = (await strapi.db.query(SITE_UID).findOne({
          where: { documentId: { $ne: source } },
          populate: { theme: { populate: ['accentOverrides'] } },
        })) as { theme: unknown } | null
        await dropClones(source)
        expect(res.status).toBe(200)
        expect(cloned?.theme).toMatchObject(FULL)
      }
    )

    describe('a create on a site that already exists', () => {
      const ALL_FIELDS = [...THEME_FIELDS, ...ACCENT_FIELDS]
      const LOCALES = ['en', 'fr']
      const defaultSite = { id: '' }
      let site = ''

      /** The theme of every row of the site, without the ids of the rows. */
      const themes = async () => {
        const rows = (await strapi.db.query(SITE_UID).findMany({
          where: { documentId: site },
          populate: { theme: { populate: ['accentOverrides'] } },
          orderBy: { id: 'asc' },
        })) as { locale: string; theme: typeof FULL | null }[]
        return rows.map(({ locale, theme }) => ({
          locale,
          theme: theme && {
            themeId: theme.themeId,
            themeVersion: theme.themeVersion,
            themeDigest: theme.themeDigest,
            defaultMode: theme.defaultMode,
            displayFont: theme.displayFont,
            accentOverrides: theme.accentOverrides.map(({ mode, color }) => ({ mode, color })),
          },
        }))
      }
      const create = async (token: string, data: Record<string, unknown>): Promise<Answer<Reply>> =>
        await http()
          .post(`/content-manager/collection-types/${SITE_UID}?locale=fr`)
          .set(as(token))
          .send({ ...REQUIRED, name: 'Site en français', locale: 'fr', documentId: site, ...data })
      const IN_EN = { locale: 'en', theme: FULL }
      const IN_FR = { locale: 'fr', theme: FULL }

      beforeAll(async () => {
        await i18nLocales().create({ code: 'fr', name: 'French (fr)' })
        defaultSite.id = await documentId()
      })
      afterAll(async () => {
        const locales = i18nLocales()
        await locales.delete({ id: (await locales.findByCode('fr'))!.id })
      })
      beforeEach(async () => {
        const created = (await strapi.documents(SITE_UID as never).create({
          locale: 'en',
          data: { ...REQUIRED, name: 'Second site', theme: FULL },
        } as never)) as { documentId: string }
        site = created.documentId
      })
      afterEach(async () => {
        await dropClones(defaultSite.id)
      })

      it.each([
        ['with the theme fields', { themeFields: ALL_FIELDS }],
        ['with some of the theme fields', { themeFields: ['theme.themeId'] }],
        ['without the theme fields', { themeFields: [] as string[] }],
        ['with the permission and no theme field', { themeFields: [], canManage: true }],
        ['with the permission and the theme fields', { themeFields: ALL_FIELDS, canManage: true }],
      ])('keeps the theme in every language when a role %s sends none', async (_who, options) => {
        const token = await signInWithNewRole({ ...options, locales: LOCALES })
        const res = await create(token, {})
        expect([res.status, await themes()]).toEqual([201, [IN_EN, IN_FR]])
      })

      it('keeps the theme in every language when an admin token sends none, and refuses one that sends it', async () => {
        const key = await adminTokenWithUpdate([UPDATE, CREATE], true, LOCALES)
        for (const theme of [null, OTHER, FULL]) {
          expect((await create(key, { theme })).status).toBe(403)
          expect(await themes()).toEqual([IN_EN])
        }
        const res = await create(key, {})
        expect([res.status, await themes()]).toEqual([201, [IN_EN, IN_FR]])
      })

      it('refuses a theme that is not the stored one without the permission, and stores nothing', async () => {
        const token = await signInWithNewRole({ themeFields: ALL_FIELDS, locales: LOCALES })
        const [row] = await rowsOf<{ theme: { id: number } }>(SITE_UID).findMany({
          where: { documentId: site },
          populate: ['theme'],
        })
        for (const [what, theme] of [
          ['another theme', OTHER],
          ['no theme', null],
          ['a part of the theme', PIN],
          ['a part of the theme, with its row id', { id: row!.theme.id, ...PIN }],
        ] as const) {
          const res = await create(token, { theme })
          expect([what, res.status]).toEqual([what, 403])
          expect(res.body.error.message).toContain(MANAGE)
          expect([what, await themes()]).toEqual([what, [IN_EN]])
        }
        const res = await create(token, { theme: FULL })
        expect([res.status, await themes()]).toEqual([201, [IN_EN, IN_FR]])
      })

      it.each([
        ['a list', (id: string) => [id]],
        ['a list in a list', (id: string) => [[id]]],
      ])('keeps the theme when the id comes as %s', async (_what, form) => {
        const token = await signInWithNewRole({ themeFields: [], locales: LOCALES })
        await create(token, { documentId: form(site) })
        const [first, ...others] = await themes()
        expect(first).toEqual(IN_EN)
        expect(others.every(({ theme }) => theme !== null)).toBe(true)
      })

      it('stores the theme a role with the permission sends', async () => {
        const token = await signInWithNewRole({
          themeFields: ALL_FIELDS,
          canManage: true,
          locales: LOCALES,
        })
        const res = await create(token, { theme: OTHER })
        expect(res.status).toBe(201)
        expect((await themes()).map(({ theme }) => theme?.themeId)).toEqual(['beta', 'beta'])
      })

      // The Content Manager adds a language to a site with an `update`, and drops from it the fields
      // the role may not create.
      const WITHOUT_FONT = ALL_FIELDS.filter((field) => field !== 'theme.displayFont')
      const DIFFERENT_FIELDS = [
        ['may create more', { themeFields: WITHOUT_FONT, createThemeFields: ALL_FIELDS }],
        ['may update more', { themeFields: ALL_FIELDS, createThemeFields: WITHOUT_FONT }],
      ] as const
      const signInWithDifferentFields = (options: (typeof DIFFERENT_FIELDS)[number][1]) =>
        signInWithNewRole({
          themeFields: [...options.themeFields],
          createThemeFields: [...options.createThemeFields],
          locales: LOCALES,
        })
      const update = async (token: string, data: Record<string, unknown>): Promise<Answer<Reply>> =>
        await http()
          .put(`/content-manager/collection-types/${SITE_UID}/${site}`)
          .set(as(token))
          .send({ ...REQUIRED, name: 'Saved site', ...data })
      const dropLocale = (locale: string) =>
        strapi.documents(SITE_UID as never).delete({ documentId: site, locale } as never)

      it('adds a language with the stored theme for a role whose create and update fields differ', async () => {
        for (const [who, options] of DIFFERENT_FIELDS) {
          const token = await signInWithDifferentFields(options)
          const res = await update(token, { locale: 'fr', theme: FULL })
          expect([who, res.status, await themes()]).toEqual([who, 200, [IN_EN, IN_FR]])
          await dropLocale('fr')
        }
      })

      it('refuses a new language with another theme for a role whose create and update fields differ', async () => {
        for (const [who, options] of DIFFERENT_FIELDS) {
          const token = await signInWithDifferentFields(options)
          const changes: [string, Record<string, unknown> | null][] = [
            ['another theme', { ...FULL, ...OTHER }],
            ['no theme', null],
          ]
          if (who === 'may create more') {
            changes.push(
              ['another font', { ...FULL, displayFont: 'inter' }],
              // The stored value of a field the role may not update looked empty too.
              ['an emptied font', { ...FULL, displayFont: null }]
            )
          }
          for (const [what, theme] of changes) {
            const res = await update(token, { locale: 'fr', theme })
            expect([who, what, res.status]).toEqual([who, what, 403])
            expect(res.body.error.message).toContain(MANAGE)
            expect([who, what, await themes()]).toEqual([who, what, [IN_EN]])
          }
        }
      })

      it.each([
        ['another value', 'inter'],
        ['an empty value', null],
      ])(
        'adds a language and keeps the theme when a role sends %s in a theme field it may update and not create',
        async (_what, displayFont) => {
          const [, [, options]] = DIFFERENT_FIELDS
          const token = await signInWithDifferentFields(options)
          const res = await update(token, { locale: 'fr', theme: { ...FULL, displayFont } })
          expect([res.status, await themes()]).toEqual([200, [IN_EN, IN_FR]])
        }
      )

      it('reads a save that names no language as one in the default language', async () => {
        for (const [who, options] of DIFFERENT_FIELDS) {
          const token = await signInWithDifferentFields(options)
          // The site has the default language: an update of its row.
          const updated = await update(token, { theme: FULL })
          expect([who, updated.status, await themes()]).toEqual([who, 200, [IN_EN]])
        }
        // The site has another language only: the save adds the default one.
        await update(await signInAs('strapi-super-admin'), { locale: 'fr', theme: FULL })
        for (const [who, options] of DIFFERENT_FIELDS) {
          await dropLocale('en')
          expect(await themes()).toEqual([IN_FR])
          const token = await signInWithDifferentFields(options)
          const added = await update(token, { theme: FULL })
          expect([who, added.status, await themes()]).toEqual([who, 200, [IN_FR, IN_EN]])
        }
      })
    })

    it('refuses a write outside the Content Manager that changes the theme, for a session without the permission', async () => {
      const state = {
        auth: { strategy: { name: 'admin' } },
        user: { roles: [{ code: 'strapi-editor' }] },
        userAbility: { can: () => false },
        route: { info: { pluginName: 'micelio' } },
      }
      const id = await documentId()
      const before = await settings()
      await strapi.requestContext.run({ state, request: { headers: {} } } as never, async () => {
        await expect(
          documents().update({
            documentId: id,
            locale: 'en',
            data: { name: 'Written by a plugin', theme: OTHER },
          })
        ).rejects.toMatchObject({ details: { code: 'themesForbidden' } })
      })
      const after = await settings()
      expect(after.name).toBe(before.name)
      expect(after.theme).toMatchObject(PIN)
    })

    it('drops a change of the other theme fields from a write outside the Content Manager, for a session without the permission', async () => {
      await storeTheme(FULL)
      const state = {
        auth: { strategy: { name: 'admin' } },
        user: { roles: [{ code: 'strapi-editor' }] },
        userAbility: { can: () => false },
        route: { info: { pluginName: 'micelio' } },
      }
      const id = await documentId()
      await strapi.requestContext.run({ state, request: { headers: {} } } as never, async () => {
        await documents().update({
          documentId: id,
          locale: 'en',
          data: { name: 'Written by a plugin', theme: { ...FULL, displayFont: 'inter' } },
        })
      })
      expect((await settings()).name).toBe('Written by a plugin')
      expect(await storedTheme()).toMatchObject({ ...PIN, displayFont: 'fraunces' })
    })

    it('takes the theme, and only the theme, out of the fields Editor and Author write', async () => {
      for (const code of ['strapi-editor', 'strapi-author']) {
        const rows = await siteWrites(code)
        expect(rows.length).toBeGreaterThan(0)
        for (const row of rows) {
          const fields = row.properties.fields ?? []
          expect(fields.some((field) => field === 'theme' || field.startsWith('theme.'))).toBe(
            false
          )
          expect(fields).toContain('name')
          expect(fields).toContain('author.name')
        }
      }
      const admin = await siteWrites('strapi-super-admin')
      expect(admin.some((row) => (row.properties.fields ?? []).includes('theme.themeId'))).toBe(
        true
      )
    })
  })

  describe('the migration', () => {
    it('is idempotent: once every role is restricted, a run changes nothing', async () => {
      // Roles the earlier tests created with the theme fields are restricted by this first run.
      await restrictThemeToSuperAdmin(strapi)
      expect(await restrictThemeToSuperAdmin(strapi)).toBe(0)
      expect(await restrictThemeToSuperAdmin(strapi)).toBe(0)
    })

    it('restores a role that was given the theme, once, and then leaves it alone', async () => {
      const [row] = (await permissions().findMany({
        where: { subject: SITE_UID, action: UPDATE, role: { code: 'strapi-editor' } },
      })) as { id: number; properties: { fields: string[] } }[]
      await permissions().update({
        where: { id: row!.id },
        data: {
          properties: {
            fields: [...row!.properties.fields, 'theme.themeId', 'theme.themeVersion'],
          },
        },
      })
      expect(await restrictThemeToSuperAdmin(strapi)).toBe(1)
      expect(await restrictThemeToSuperAdmin(strapi)).toBe(0)
      const fields = (await siteWrites('strapi-editor')).flatMap(
        (write) => write.properties.fields ?? []
      )
      expect(fields.some((field) => field.startsWith('theme'))).toBe(false)
    })

    it('gives a permission that lists no fields the list of the others', async () => {
      const [row] = (await permissions().findMany({
        where: { subject: SITE_UID, action: UPDATE, role: { code: 'strapi-author' } },
      })) as { id: number }[]
      await permissions().update({ where: { id: row!.id }, data: { properties: {} } })
      expect(await restrictThemeToSuperAdmin(strapi)).toBe(1)
      const [after] = await permissions().findMany({ where: { id: row!.id } })
      const fields = (after as { properties: { fields: string[] } }).properties.fields
      expect(fields).toContain('name')
      expect(fields.some((field) => field.startsWith('theme'))).toBe(false)
    })
  })

  describe('API tokens', () => {
    it.each([
      ['frontend', FRONTEND_TOKEN_PERMISSIONS],
      ['frontend with the preview', PREVIEW_FRONTEND_TOKEN_PERMISSIONS],
      ['build', BUILD_TOKEN_PERMISSIONS],
    ])('the %s token has find only on the site settings', (_name, actions) => {
      const siteActions = actions.filter((action) => action.startsWith(`${SITE_SETTING_ACTION}.`))
      expect(siteActions).toEqual([`${SITE_SETTING_ACTION}.find`])
    })

    it('cannot update the site settings with the content API without a role that grants it', async () => {
      const res = await http()
        .put('/api/site-setting')
        .send({ data: { theme: OTHER } })
      // The route has no PUT any more: the method is refused before the token is looked at.
      expect([401, 403, 405]).toContain(res.status)
      expect((await settings()).theme).toMatchObject(PIN)
    })

    it.each([
      ['frontend', FRONTEND_KEY],
      ['build', BUILD_KEY],
    ])(
      'the real %s token cannot write the theme through the content API and gets 401 on the picker',
      async (_name, key) => {
        const put = await http()
          .put('/api/site-setting')
          .set(as(key))
          .send({ data: { theme: OTHER } })
        expect(put.status).toBe(405)
        // The site's own content API route reads only.
        const site = await http()
          .put(`/api/micelio/sites/${await documentId()}`)
          .set(as(key))
          .send({ data: { theme: OTHER } })
        expect([403, 404, 405]).toContain(site.status)
        expect((await settings()).theme).toMatchObject(PIN)
        const picker = await http().get('/theme-picker/themes').set(as(key))
        expect(picker.status).toBe(401)
      }
    )

    it('keeps the theme as it was when an admin token that may update the site settings saves it', async () => {
      const key = await adminTokenWithUpdate()
      const res = await http()
        .put(await siteEntry())
        .set(as(key))
        .send({ name: 'Edited by an admin token', theme: OTHER })
      expect(res.status).toBe(403)
      expect((await settings()).theme).toMatchObject(PIN)

      const nameOnly = await http()
        .put(await siteEntry())
        .set(as(key))
        .send({ name: 'Edited by an admin token' })
      expect(nameOnly.status).toBe(200)
      expect((await settings()).name).toBe('Edited by an admin token')
    })

    it('refuses an admin token that may create the site settings when it clones them with another theme', async () => {
      const key = await adminTokenWithUpdate([UPDATE, CREATE])
      const before = await strapi.db.query(SITE_UID).count({})
      const res = await http()
        .post(`/content-manager/collection-types/${SITE_UID}/clone/${await documentId()}?locale=en`)
        .set(as(key))
        .send({ name: 'Cloned by an admin token', ...REQUIRED, theme: OTHER })
      expect(res.status).toBe(403)
      expect(await strapi.db.query(SITE_UID).count({})).toBe(before)
    })

    it('refuses an admin token that sends the theme, with the themes permission too', async () => {
      const key = await adminTokenWithUpdate([UPDATE], true)
      const before = await settings()
      // The stored theme too: a token may not send it at all.
      for (const theme of [OTHER, PIN]) {
        const res = await http()
          .put(await siteEntry())
          .set(as(key))
          .send({ name: 'Edited by an admin token', theme })
        expect(res.status).toBe(403)
        expect(await settings()).toEqual(before)
      }
    })

    it('takes the theme out of the stored permissions of an admin token', async () => {
      await restrictThemeToSuperAdmin(strapi) // tokens of the earlier tests
      await adminTokenWithUpdate()
      const rows = (await permissions().findMany({
        where: { subject: SITE_UID, action: UPDATE, apiToken: { $notNull: true } },
      })) as { id: number; properties: { fields: string[] } }[]
      const open = rows.filter((row) => row.properties.fields.some((f) => f.startsWith('theme')))
      expect(open).toHaveLength(1)
      expect(await restrictThemeToSuperAdmin(strapi)).toBe(1)
      const after = (await permissions().findMany({
        where: { id: { $in: rows.map((row) => row.id) } },
      })) as { properties: { fields: string[] } }[]
      for (const row of after) {
        expect(row.properties.fields).toContain('name')
        expect(row.properties.fields.some((field) => field.startsWith('theme'))).toBe(false)
      }
      expect(await restrictThemeToSuperAdmin(strapi)).toBe(0)
    })
  })

  describe('the picker route', () => {
    const route = '/theme-picker/themes?id=alpha&version=1.0.0'

    it('answers the Super Admin with the registry themes and the update on offer', async () => {
      const token = await signInAs('strapi-super-admin')
      const res: Answer<Reply> = await http().get(route).set(as(token))
      expect(res.status).toBe(200)
      expect(res.body.data.indexAvailable).toBe(true)
      expect(res.body.data.themes.map((theme) => theme.id)).toEqual(['alpha', 'beta'])
      expect(res.body.data.update.version).toBe('1.1.0')
      expect(res.body.data.status).toBeNull()
    })

    it.each(['strapi-editor', 'strapi-author'])('refuses %s', async (code) => {
      const token = await signInAs(code)
      const res = await http().get(route).set(as(token))
      expect(res.status).toBe(403)
    })

    it('refuses a visitor and an API token', async () => {
      expect((await http().get(route)).status).toBe(401)
      const res = await http().get(route).set(as('not-a-session'))
      expect(res.status).toBe(401)
    })

    it('answers with no themes, and logs, when the registry cannot be read', async () => {
      const token = await signInAs('strapi-super-admin')
      process.env.MICELIO_THEME_REGISTRY = '127.0.0.1:1/test/themes'
      try {
        const res: Answer<Reply> = await http().get(route).set(as(token))
        expect(res.status).toBe(200)
        expect(res.body.data).toEqual({
          indexAvailable: false,
          themes: [],
          update: null,
          status: null,
        })
      } finally {
        process.env.MICELIO_THEME_REGISTRY = registry.address
      }
    })
  })
})
