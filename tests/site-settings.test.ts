import { describe, it, expect, beforeAll, beforeEach, afterAll } from '@jest/globals'
import request from 'supertest'
import { SITE_UID } from '@micelio/strapi-plugin-core/strapi-server'
import { setupStrapi, cleanupStrapi } from './strapi'
import { setPublicPermissions, setRolePermissions } from './helpers/permissions'
import type { ApiSiteSetting } from './helpers/api-types'
import { apiTokens, locales as i18nLocales, type Answer } from './helpers/typed-reads'
import {
  neutralSiteSettings,
  revokeSiteSettingPermissions,
  seedSiteSettings,
} from '../src/migrations/site-settings'

// The frontend reads the site's identity and modules (micelio#233, #234)
// with its custom API token; nobody else reads them.

// The action of the alias route of the retired single type, which the frontend token holds.
const SITE_SETTING = 'api::site-setting.site-setting'
const SEED_MARKER = { type: 'core', name: 'migrations', key: 'site-seed' }
const MODULES = ['newsletter', 'comments', 'accounts', 'drafts', 'fediverse', 'search', 'support']

/** The default site's documents: the settings are written there, the alias only reads them. */
const sites = () =>
  strapi.documents(SITE_UID as never) as unknown as {
    findFirst(params?: object): Promise<{ documentId: string } | null>
    update(params: object): Promise<unknown>
  }

describe('Site settings', () => {
  let auth: { Authorization: string }

  const http = () => request(strapi.server.httpServer)

  async function read(locale?: string, populate: unknown = '*'): Promise<ApiSiteSetting> {
    const res: Answer<{ data: ApiSiteSetting }> = await http()
      .get('/api/site-setting')
      .query({ populate, ...(locale ? { locale } : {}) })
      .set(auth)
    expect(res.status).toBe(200)
    return res.body.data
  }

  async function documentId(): Promise<string> {
    const site = await sites().findFirst({ filters: { isDefault: true } })
    return site!.documentId
  }

  beforeAll(async () => {
    await setupStrapi()
    const { accessKey } = await apiTokens().create({
      name: 'frontend',
      type: 'custom',
      lifespan: null,
      permissions: [`${SITE_SETTING}.find`],
    })
    auth = { Authorization: `Bearer ${accessKey}` }
  })

  afterAll(async () => {
    await cleanupStrapi()
  })

  it('returns neutral settings, seeded on boot, to the frontend token', async () => {
    const settings = await read()

    expect(settings).toMatchObject({
      locale: 'en',
      name: 'Micelio',
      description: 'A site built with Micelio',
      // FRONTEND_URL is unset in tests and the default site gets no development default.
      url: null,
      defaultLocale: 'en',
      author: null,
      contactEmail: null,
      privacyContactEmail: null,
      privacyUpdatedAt: null,
      supportHandle: null,
      logo: null,
      favicon: null,
      defaultOgImage: null,
      // No theme: the frontend keeps its default theme as it is.
      theme: null,
    })
    expect(settings.socialLinks).toEqual([])
    expect(Object.fromEntries(MODULES.map((name) => [name, settings.modules[name]]))).toEqual(
      Object.fromEntries(MODULES.map((name) => [name, true]))
    )
  })

  it('seeds every configured locale among English and Spanish, only once', async () => {
    expect(await seedSiteSettings(strapi)).toEqual([])

    await i18nLocales().create({ code: 'es', name: 'Spanish (es)' })
    await strapi.store.delete(SEED_MARKER)

    expect(await seedSiteSettings(strapi)).toEqual(['en', 'es'])
    expect(await seedSiteSettings(strapi)).toEqual([])

    const spanish = await read('es')
    expect(spanish).toMatchObject({
      locale: 'es',
      name: 'Micelio',
      description: 'Un sitio hecho con Micelio',
    })
    expect(spanish.socialLinks).toEqual([])
  })

  it('seeds nothing on an instance that still has rows in the single type, and does not write it', async () => {
    await strapi.store.delete(SEED_MARKER)
    const single = strapi.db.query(SITE_SETTING)
    await single.create({ data: { name: 'Old', defaultLocale: 'en', locale: 'en', modules: {} } })
    const before = await single.count()
    try {
      expect(await seedSiteSettings(strapi)).toEqual([])
      expect(await strapi.store.get(SEED_MARKER)).toBeTruthy()
      expect(await single.count()).toBe(before)
    } finally {
      await single.deleteMany({ where: { name: 'Old' } })
    }
  })

  it('never seeds anything that identifies BogDev', () => {
    const seeded = JSON.stringify([
      neutralSiteSettings('en', 'en'),
      neutralSiteSettings('es', 'es'),
    ])
    expect(seeded).not.toMatch(/bogdev|bogd3v|ale9420|alejandro|hotmail/i)
  })

  it('keeps the other modules on when one is turned off', async () => {
    await sites().update({
      documentId: await documentId(),
      locale: 'en',
      data: { modules: { newsletter: false } },
    })

    const { modules } = await read()
    expect(modules.newsletter).toBe(false)
    for (const name of MODULES.filter((module) => module !== 'newsletter')) {
      expect(modules[name]).toBe(true)
    }
  })

  describe('theme', () => {
    const VALID_THEME = {
      themeId: 'bogota',
      defaultMode: 'dia',
      accentOverrides: [
        { mode: 'noche', color: '#FF7A1A' },
        { mode: 'dia', color: '#a3410f' },
      ],
      displayFont: 'fraunces',
    }

    async function saveTheme(theme: unknown) {
      return sites().update({
        documentId: await documentId(),
        locale: 'en',
        data: { theme },
      })
    }

    it('saves a theme for every locale and returns its overrides when populated', async () => {
      await saveTheme(VALID_THEME)

      const populated = await read('en', { theme: { populate: '*' } })
      expect(populated.theme).toMatchObject({
        themeId: 'bogota',
        defaultMode: 'dia',
        displayFont: 'fraunces',
      })
      expect(populated.theme!.accentOverrides!.map(({ mode, color }) => ({ mode, color }))).toEqual(
        VALID_THEME.accentOverrides
      )

      // populate=* reaches the theme but not the component nested in it.
      const shallow = await read()
      expect(shallow.theme).toMatchObject({ themeId: 'bogota', displayFont: 'fraunces' })
      expect(shallow.theme!.accentOverrides).toBeUndefined()

      // Not localized: the Spanish settings share it.
      expect((await read('es')).theme).toMatchObject({ themeId: 'bogota' })
    })

    it('accepts an empty theme, which keeps the default', async () => {
      await saveTheme({})
      expect((await read('en', { theme: { populate: '*' } })).theme).toMatchObject({
        themeId: null,
        defaultMode: null,
        displayFont: null,
        accentOverrides: [],
      })
    })

    it.each([
      ['a three-digit hex', { accentOverrides: [{ mode: 'noche', color: '#fff' }] }],
      ['a color name', { accentOverrides: [{ mode: 'noche', color: 'red' }] }],
      ['a hex with a non-hex digit', { accentOverrides: [{ mode: 'noche', color: '#12345g' }] }],
      ['a hex with alpha', { accentOverrides: [{ mode: 'noche', color: '#ff7a1a80' }] }],
      ['a hex without #', { accentOverrides: [{ mode: 'noche', color: 'ff7a1a' }] }],
      ['an override without a color', { accentOverrides: [{ mode: 'noche' }] }],
      ['an override without a mode', { accentOverrides: [{ color: '#ff7a1a' }] }],
      ['a mode that is not a slug', { accentOverrides: [{ mode: 'Noche', color: '#ff7a1a' }] }],
      ['a theme id that is not a slug', { themeId: '../bogota' }],
      ['a default mode that is not a slug', { defaultMode: 'día' }],
      ['a display font outside the curated list', { displayFont: 'comic-sans' }],
      [
        'two overrides for the same mode',
        {
          accentOverrides: [
            { mode: 'noche', color: '#ff7a1a' },
            { mode: 'noche', color: '#2ee6b6' },
          ],
        },
      ],
    ])('rejects %s', async (_case, theme) => {
      await expect(saveTheme(theme)).rejects.toMatchObject({ name: 'ValidationError' })
    })
  })

  it('rejects readers without the frontend token', async () => {
    expect((await http().get('/api/site-setting')).status).toBe(403)

    const { accessKey } = await apiTokens().create({
      name: 'other',
      type: 'custom',
      lifespan: null,
      permissions: [],
    })
    const other = await http()
      .get('/api/site-setting')
      .set({ Authorization: `Bearer ${accessKey}` })
    expect(other.status).toBe(403)
  })

  it('revokes every role permission on the site settings', async () => {
    await setPublicPermissions('site-setting', ['find'])
    await setRolePermissions('authenticated', 'site-setting', ['find'])
    expect((await http().get('/api/site-setting')).status).toBe(200)

    expect(await revokeSiteSettingPermissions(strapi)).toBe(2)
    expect(await revokeSiteSettingPermissions(strapi)).toBe(0)
    expect((await http().get('/api/site-setting')).status).toBe(403)
  })

  it.each([
    ['a site URL that is not http(s)', { url: 'ftp://bogdev.com.co' }],
    ['an author URL that is not http(s)', { author: { name: 'Ana', url: 'javascript:alert(1)' } }],
    [
      'a social link URL that is not http(s)',
      { socialLinks: [{ network: 'github', url: 'github.com/ale9420' }] },
    ],
    ['an unknown network', { socialLinks: [{ network: 'myspace', url: 'https://myspace.com' }] }],
    ['a malformed contact email', { contactEmail: 'not-an-email' }],
    ['a malformed privacy email', { privacyContactEmail: 'ana@' }],
    ['a security contact with an http scheme', { securityContact: 'http://example.com/security' }],
    ['a security contact with a script scheme', { securityContact: 'javascript:alert(1)' }],
    ['a security contact with a tel scheme', { securityContact: 'tel:+15550100' }],
    ['a security contact that is not a URI', { securityContact: 'security@example.com' }],
    ['a mailto contact without an address', { securityContact: 'mailto:' }],
    ['an https contact without a host', { securityContact: 'https://' }],
    [
      'a security contact on several lines',
      { securityContact: 'mailto:a@example.com\nmailto:b@example.com' },
    ],
    [
      'a security contact with a control character',
      { securityContact: 'mailto:a@example.com\u0000' },
    ],
    ['a security contact with an uppercase scheme', { securityContact: 'MAILTO:a@example.com' }],
    ['an https contact without slashes', { securityContact: 'https:example.com' }],
    ['an https contact with a backslash', { securityContact: 'https:\\\\example.com' }],
    ['an https contact with credentials', { securityContact: 'https://user:pw@example.com' }],
    [
      'a mailto contact with two addresses',
      { securityContact: 'mailto:a@example.com,b@example.com' },
    ],
    [
      'a mailto contact with an encoded comma',
      { securityContact: 'mailto:a@example.com%2Cb@example.com' },
    ],
    ['a mailto contact with a cc', { securityContact: 'mailto:a@example.com?cc=b@example.com' }],
    [
      'a mailto contact with an encoded line break',
      { securityContact: 'mailto:a@example.com?subject=%0D%0ABcc:b@example.com' },
    ],
    [
      'a security contact with a zero-width space',
      { securityContact: 'mailto:a@example.com\u200b' },
    ],
    [
      'a security contact with a bidi override',
      { securityContact: 'https://example.com/\u202efdp' },
    ],
    [
      'a security contact with a non-breaking space',
      { securityContact: 'https://example.com/\u00a0x' },
    ],
    ['a security contact that is not a string', { securityContact: 42 }],
    ['a security contact with a space', { securityContact: 'https://example.com/a b' }],
    [
      'a security contact longer than 512 characters',
      { securityContact: `https://example.com/${'a'.repeat(512)}` },
    ],
  ])('rejects %s', async (_case, data) => {
    await expect(
      sites().update({
        documentId: await documentId(),
        locale: 'en',
        data,
      })
    ).rejects.toMatchObject({ name: 'ValidationError' })
  })

  describe('security contact', () => {
    beforeEach(async () => {
      await sites().update({
        documentId: await documentId(),
        locale: 'en',
        data: { securityContact: '' },
      })
    })

    async function saveContact(securityContact: string): Promise<void> {
      await sites().update({
        documentId: await documentId(),
        locale: 'en',
        data: { securityContact },
      })
    }

    it('is empty by default and returned to the frontend token', async () => {
      expect((await read()).securityContact || null).toBeNull()
    })

    it.each([
      ['a mailto URI', 'mailto:security@example.com'],
      ['a mailto URI with a subject', 'mailto:security@example.com?subject=Report'],
      ['an https URI', 'https://example.com/security'],
    ])('accepts %s and returns it to the frontend token', async (_case, value) => {
      await saveContact(value)
      expect((await read()).securityContact).toBe(value)
    })

    it('trims surrounding whitespace', async () => {
      await saveContact('  https://example.com/security \n')
      expect((await read()).securityContact).toBe('https://example.com/security')
    })

    it('can be cleared', async () => {
      await saveContact('https://example.com/security')
      await saveContact('')
      expect((await read()).securityContact).toBe('')
    })
  })

  describe('privacy jurisdiction', () => {
    async function saveJurisdiction(privacyJurisdiction: string | null): Promise<void> {
      await sites().update({
        documentId: await documentId(),
        locale: 'en',
        data: { privacyJurisdiction },
      })
    }

    it('is declared as a shared enumeration with the single value colombia', () => {
      const attribute = strapi.contentType(SITE_UID).attributes.privacyJurisdiction

      expect(attribute).toMatchObject({
        type: 'enumeration',
        enum: ['colombia'],
        pluginOptions: { i18n: { localized: false } },
      })
      expect(attribute).not.toHaveProperty('default')
    })

    it('is empty on a fresh instance and returned to the frontend token', async () => {
      const settings = await read()

      expect(settings).toHaveProperty('privacyJurisdiction')
      expect(settings.privacyJurisdiction ?? null).toBeNull()
    })

    it('accepts colombia, returns it and can be cleared', async () => {
      await saveJurisdiction('colombia')
      expect((await read()).privacyJurisdiction).toBe('colombia')

      await saveJurisdiction(null)
      expect((await read()).privacyJurisdiction ?? null).toBeNull()
    })

    it.each([
      ['an unknown jurisdiction', 'atlantis'],
      ['another case', 'Colombia'],
      ['an empty string', ''],
    ])('rejects %s', async (_case, value) => {
      await expect(saveJurisdiction(value)).rejects.toMatchObject({ name: 'ValidationError' })
    })
  })

  describe('fediverse profile (#303)', () => {
    // The populate of the frontend's site request (micelio `server/lib/constants.ts`, SITE_POPULATE):
    // it names what it reads, so a new component of the single type must not reach it.
    const FRONTEND_POPULATE = {
      author: { fields: ['name', 'url'] },
      logo: { fields: ['url', 'alternativeText', 'width', 'height'] },
      favicon: { fields: ['url', 'alternativeText', 'width', 'height'] },
      defaultOgImage: { fields: ['url', 'alternativeText', 'width', 'height'] },
      socialLinks: true,
      modules: true,
      theme: { populate: '*' },
      homePage: { fields: ['slug'] },
    }

    /** The response as the frontend reads it, without the timestamps every save moves. */
    async function frontendResponse(): Promise<unknown> {
      const settings = await read('en', FRONTEND_POPULATE)
      delete settings.updatedAt
      delete settings.publishedAt
      return settings
    }

    it('leaves the frontend response as it was, and shows the profile only when asked', async () => {
      const before = await frontendResponse()

      await sites().update({
        documentId: await documentId(),
        locale: 'en',
        data: { fediverse: { username: 'news_desk', summary: 'A bio.', discoverable: false } },
      })

      expect(JSON.stringify(await frontendResponse())).toBe(JSON.stringify(before))
      // populate=* reaches the component's fields but not the media inside it.
      const shallow = await read()
      expect(shallow.fediverse).toMatchObject({ username: 'news_desk' })
      expect(shallow.fediverse).not.toHaveProperty('header')
      expect(await read('en', { fediverse: true })).toMatchObject({
        fediverse: { username: 'news_desk', summary: 'A bio.', discoverable: false },
      })
    })
  })
})
