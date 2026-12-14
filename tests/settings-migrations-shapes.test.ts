/**
 * What the migrations of the settings, the pages and the sites do with a value that does not have
 * the shape they read, and with the stored values a real database can hold. A fake Strapi answers
 * them, since a real one does not hand out the wrong shapes.
 */
import { describe, expect, it, jest } from '@jest/globals'
import type { Core } from '@strapi/strapi'
import { SITE_UID } from '@micelio/strapi-plugin-core/strapi-server'
import { applyAccountSettings } from '../src/migrations/account-settings'
import { grantEditorsPageSettings } from '../src/migrations/admin-page-settings'
import { grantEditorsPageSite } from '../src/migrations/admin-page-site'
import { ensureDefaultSiteUrl } from '../src/migrations/default-site-url'
import { revokePagePermissions } from '../src/migrations/page-permissions'
import { assignPagesToDefaultSite } from '../src/migrations/page-site'
import { copySiteSettingsToSite } from '../src/migrations/site-settings-to-site'
import { revokeSiteSettingPermissions, seedSiteSettings } from '../src/migrations/site-settings'
import { restrictThemeToSuperAdmin } from '../src/migrations/theme-permissions'

const SITE_SETTING = 'api::site-setting.site-setting'
const PAGE = 'api::page.page'

type Answer = (...args: unknown[]) => Promise<unknown>

/** A method that resolves to `value`, and records what it was asked. */
const answers = (value: unknown) => jest.fn<Answer>().mockResolvedValue(value)

interface Repository {
  findOne?: unknown
  findMany?: unknown
  findFirst?: unknown
  create?: unknown
}

interface Fake {
  /** `db.query(uid)`, by uid. */
  db?: Record<string, Repository>
  /** `documents(uid)`, by uid. */
  documents?: Record<string, Repository>
  /** `service(uid)`, by uid. */
  services?: Record<string, unknown>
  /** The i18n plugin's locales service. */
  locales?: unknown
  /** `contentType(uid).attributes`, by uid. */
  types?: Record<string, object> | undefined
  components?: Record<string, { attributes: object }>
  /** `store.get(marker)`. */
  marker?: unknown
  /** The users-permissions plugin store, by key. */
  stored?: Record<string, unknown>
  /** The attributes of the site's metadata. */
  metadata?: object | undefined
}

const LOCALES = {
  getDefaultLocale: () => Promise.resolve('en'),
  find: () => Promise.resolve([{ code: 'en' }, { code: 'es' }]),
}

function fakeStrapi(fake: Fake = {}) {
  const repository = (answered: Repository = {}) => ({
    findOne: answers(answered.findOne ?? null),
    findMany: answers(answered.findMany ?? []),
    findFirst: answers(answered.findFirst ?? null),
    create: answers(answered.create ?? { id: 9 }),
    update: answers({}),
    deleteMany: answers({}),
    count: answers(0),
  })
  const cached = (repositories: Record<string, Repository>) => {
    const made = new Map<string, ReturnType<typeof repository>>()
    return (uid: string) => {
      const found = made.get(uid) ?? repository(repositories[uid])
      made.set(uid, found)
      return found
    }
  }
  const query = cached(fake.db ?? {})
  const documents = cached(fake.documents ?? {})
  const pluginStore = {
    get: ({ key }: { key: string }) => Promise.resolve(fake.stored?.[key] ?? null),
    set: answers(undefined),
  }
  const written = jest.fn<(values: unknown) => void>()
  const chain = {
    where: () => chain,
    update: (values: unknown) => {
      written(values)
      return chain
    },
    transacting: () => Promise.resolve(1),
  }
  const strapi = {
    db: {
      query,
      connection: jest.fn(() => chain),
      metadata: {
        get: () => ({
          tableName: 'pages',
          attributes: fake.metadata ?? { updatedAt: { columnName: 'updated_at' } },
        }),
      },
      transaction: (run: (context: object) => Promise<void>) => run({ trx: {} }),
    },
    documents,
    store: Object.assign(() => pluginStore, {
      get: () => Promise.resolve(fake.marker ?? null),
      set: answers(undefined),
    }),
    plugin: () => ({ service: () => fake.locales ?? LOCALES }),
    service: (uid: string) => fake.services?.[uid],
    contentType: (uid: string) => ({ attributes: fake.types?.[uid] ?? {} }),
    components: fake.components ?? {},
    log: { info: jest.fn(), error: jest.fn() },
  }
  return { strapi: strapi as unknown as Core.Strapi, query, documents, pluginStore, written }
}

const refused = (source: string) => `unexpected shape of ${source}`

/** The locales service of an instance whose default locale setting holds `value`. */
const withDefault = (value: unknown) => ({
  ...LOCALES,
  getDefaultLocale: () => Promise.resolve(value),
})

describe('applyAccountSettings', () => {
  it('refuses a role that is not an object', async () => {
    const { strapi } = fakeStrapi({
      marker: { version: 1 },
      db: { 'plugin::users-permissions.role': { findOne: 'public' } },
    })

    await expect(applyAccountSettings(strapi)).rejects.toThrow(
      refused('plugin::users-permissions.role')
    )
  })

  it('reads a stored marker version as a number, as the comparison did', async () => {
    const { strapi } = fakeStrapi({ marker: { version: '1' } })

    await expect(applyAccountSettings(strapi)).resolves.toMatchObject({ settingsApplied: false })
  })

  it('rewrites the stored templates and leaves what is not a template', async () => {
    const email = {
      email_confirmation: { options: { message: 'Hi <%= USER.username %>' } },
      reset_password: null,
      unused: { options: null },
    }
    const { strapi, pluginStore } = fakeStrapi({ stored: { email, advanced: {} } })

    await applyAccountSettings(strapi)

    expect(pluginStore.set).toHaveBeenCalledWith({ key: 'email', value: email })
    expect(email.email_confirmation.options.message).not.toContain('USER.username')
    expect(email.reset_password).toBeNull()
  })
})

describe('grantEditorsPageSettings', () => {
  const contentTypeService = (fields: unknown) => ({
    'admin::content-type': { getNestedFields: () => fields },
  })
  const roles = { 'admin::role': { findMany: [{ id: 1 }] } }

  it('refuses a content type service that cannot list fields', async () => {
    const { strapi } = fakeStrapi({ db: roles, services: { 'admin::content-type': {} } })

    await expect(grantEditorsPageSettings(strapi)).rejects.toThrow(refused('admin::content-type'))
  })

  it('refuses fields that are not a list of names', async () => {
    for (const fields of ['pageType', [1]]) {
      const { strapi } = fakeStrapi({ db: roles, services: contentTypeService(fields) })

      await expect(grantEditorsPageSettings(strapi)).rejects.toThrow(refused('admin::content-type'))
    }
  })

  it('refuses a role or a permission that is not an object', async () => {
    const services = contentTypeService(['pageType'])
    const role = fakeStrapi({ db: { 'admin::role': { findMany: ['editor'] } }, services })
    const permission = fakeStrapi({
      db: { ...roles, 'admin::permission': { findMany: ['read'] } },
      services,
    })

    await expect(grantEditorsPageSettings(role.strapi)).rejects.toThrow(refused('admin::role'))
    await expect(grantEditorsPageSettings(permission.strapi)).rejects.toThrow(
      refused('admin::permission')
    )
  })

  it('refuses a listed field that is not a name', async () => {
    const { strapi } = fakeStrapi({
      db: {
        ...roles,
        'admin::permission': { findMany: [{ id: 2, properties: { fields: [7] } }] },
      },
      services: contentTypeService(['pageType']),
    })

    await expect(grantEditorsPageSettings(strapi)).rejects.toThrow(refused('admin::permission'))
  })
})

describe('grantEditorsPageSite', () => {
  const roles = { 'admin::role': { findMany: [{ id: 1 }] } }
  const services = { 'admin::role': { addPermissions: answers(undefined) } }
  const run = (permission: unknown) =>
    grantEditorsPageSite(
      fakeStrapi({ db: { ...roles, 'admin::permission': { findMany: [permission] } }, services })
        .strapi
    )

  it('refuses a role that is not an object', async () => {
    const { strapi } = fakeStrapi({ db: { 'admin::role': { findMany: ['editor'] } }, services })

    await expect(grantEditorsPageSite(strapi)).rejects.toThrow(refused('admin::role'))
  })

  it('refuses a role service that cannot add permissions', async () => {
    const { strapi } = fakeStrapi({ db: roles, services: { 'admin::role': {} } })

    await expect(grantEditorsPageSite(strapi)).rejects.toThrow(refused('admin::role'))
  })

  it('refuses a locales service that does not answer with a list of codes', async () => {
    const source = "the i18n plugin's locales service"
    for (const locales of [{}, { find: () => 'en' }, { find: () => [{ code: 1 }] }]) {
      const { strapi } = fakeStrapi({ db: roles, services, locales })

      await expect(grantEditorsPageSite(strapi)).rejects.toThrow(refused(source))
    }
  })

  it('refuses a permission that is not an object', async () => {
    await expect(run('read')).rejects.toThrow(refused('admin::permission'))
  })

  it('refuses a permission on pages that is not an object', async () => {
    const { strapi, query } = fakeStrapi({ db: roles, services })
    // The reads of the site come first, then the permissions on pages.
    query('admin::permission').findMany.mockResolvedValueOnce([]).mockResolvedValueOnce(['update'])

    await expect(grantEditorsPageSite(strapi)).rejects.toThrow(refused('admin::permission'))
  })

  it('refuses conditions that are not a list when it rewrites them', async () => {
    await expect(run({ id: 2, properties: null, conditions: 'is-creator' })).rejects.toThrow(
      refused('admin::permission')
    )
  })

  it('gives locales to a permission whose locales are null or not there', async () => {
    for (const properties of [{ locales: null }, {}]) {
      const { strapi, query } = fakeStrapi({
        db: {
          ...roles,
          'admin::permission': { findMany: [{ id: 2, properties, conditions: null }] },
        },
        services,
      })

      await grantEditorsPageSite(strapi)

      expect(query('admin::permission').update).toHaveBeenCalledWith({
        where: { id: 2 },
        data: { properties: { locales: ['en', 'es'] }, conditions: [] },
      })
    }
  })
})

describe('ensureDefaultSiteUrl', () => {
  const row = { documentId: 'site', locale: 'en', url: null }
  const run = (rows: unknown[], locales?: unknown) => {
    process.env.FRONTEND_URL = 'https://example.test'
    const fake = fakeStrapi({ db: { [SITE_UID]: { findMany: rows } }, locales })
    return { fake, done: ensureDefaultSiteUrl(fake.strapi) }
  }

  it('refuses a site row that is not an object, or has no documentId', async () => {
    await expect(run(['site']).done).rejects.toThrow(refused(SITE_UID))
    await expect(run([{ ...row, documentId: 3 }]).done).rejects.toThrow(refused(SITE_UID))
  })

  it('refuses a locale that is neither a string nor null', async () => {
    await expect(run([{ ...row, locale: 3 }]).done).rejects.toThrow(refused(SITE_UID))
  })

  it('writes a row with no locale in the default locale', async () => {
    const { fake, done } = run([{ ...row, locale: null }])

    await done

    expect(fake.documents(SITE_UID).update).toHaveBeenCalledWith({
      documentId: 'site',
      locale: '',
      data: { url: 'https://example.test' },
    })
  })

  it('goes on with a missing default locale, and asks for the settings with it', async () => {
    for (const locale of [null, undefined]) {
      const { fake, done } = run([row], withDefault(locale))

      await expect(done).resolves.toBe('https://example.test')
      expect(fake.query(SITE_SETTING).findOne).toHaveBeenCalledWith({
        where: { locale },
        select: ['url'],
      })
    }
  })

  it('refuses a locales service that cannot be asked for the default locale', async () => {
    await expect(run([row], {}).done).rejects.toThrow(refused("the i18n plugin's locales service"))
  })
})

describe('revoking the public permissions', () => {
  const USERS = 'plugin::users-permissions.users-permissions'
  const PERMISSION = 'plugin::users-permissions.permission'

  for (const [name, revoke] of [
    ['revokePagePermissions', revokePagePermissions],
    ['revokeSiteSettingPermissions', revokeSiteSettingPermissions],
  ] as const) {
    it(`${name} refuses a permission that is not an object`, async () => {
      const { strapi } = fakeStrapi({
        db: { [PERMISSION]: { findMany: ['find'] } },
        services: { [USERS]: { initialize: answers(undefined) } },
      })

      await expect(revoke(strapi)).rejects.toThrow(refused(PERMISSION))
    })

    it(`${name} refuses a users-permissions service it cannot initialize`, async () => {
      const { strapi } = fakeStrapi({
        db: { [PERMISSION]: { findMany: [{ id: 1 }] } },
        services: { [USERS]: {} },
      })

      await expect(revoke(strapi)).rejects.toThrow(refused(USERS))
    })
  }
})

describe('assignPagesToDefaultSite', () => {
  const run = (page: unknown, metadata?: object) => {
    const fake = fakeStrapi({
      db: { [PAGE]: { findMany: [page] }, [SITE_UID]: { findOne: { id: 4 } } },
      metadata,
    })
    return { fake, done: assignPagesToDefaultSite(fake.strapi) }
  }

  it('refuses a page row that is not an object', async () => {
    await expect(run('page').done).rejects.toThrow(refused(PAGE))
  })

  it('refuses an updatedAt that is not a date', async () => {
    await expect(run({ id: 1, updatedAt: true }).done).rejects.toThrow(refused(`${PAGE} updatedAt`))
  })

  it('puts back an updatedAt of any form the database answers with', async () => {
    const at = '2026-01-02T03:04:05.000Z'
    for (const [updatedAt, expected] of [
      [at, new Date(at)],
      [new Date(at), new Date(at)],
      [Date.parse(at), new Date(at)],
      [null, new Date(0)],
    ]) {
      const { fake, done } = run({ id: 1, updatedAt })

      await done

      expect(fake.written).toHaveBeenCalledWith({ updated_at: expected })
    }
  })

  it('refuses a model with no column for updatedAt', async () => {
    for (const metadata of [{}, { updatedAt: {} }]) {
      await expect(run({ id: 1, updatedAt: null }, metadata).done).rejects.toThrow(refused(PAGE))
    }
  })
})

describe('seedSiteSettings', () => {
  it('writes each configured locale', async () => {
    const { strapi } = fakeStrapi({ db: { [SITE_UID]: { findOne: { documentId: 'site' } } } })

    await expect(seedSiteSettings(strapi)).resolves.toEqual(['en', 'es'])
  })

  const seed = (locale: unknown) => {
    const fake = fakeStrapi({
      db: { [SITE_UID]: { findOne: { documentId: 'site' } } },
      locales: withDefault(locale),
    })
    return { fake, done: seedSiteSettings(fake.strapi) }
  }

  it('goes on with a missing default locale, which it writes as a locale not given', async () => {
    for (const locale of [null, undefined]) {
      const { fake, done } = seed(locale)

      // The boot log joins the locales, and `join` leaves a missing one empty.
      expect((await done).join(', ')).toBe(', en, es')
      const [first] = fake.documents(SITE_UID).update.mock.calls[0] as [{ locale?: unknown }]
      expect(first.locale).toBeFalsy()
      expect(first).toMatchObject({
        documentId: 'site',
        data: { description: 'A site built with Micelio', defaultLocale: 'en' },
      })
    }
  })

  it('goes on with a default locale of false, as the Document Service does', async () => {
    await expect(seed(false).done).resolves.toHaveLength(3)
  })

  it('stops on a default locale the Document Service refuses', async () => {
    const fake = fakeStrapi({
      db: { [SITE_UID]: { findOne: { documentId: 'site' } } },
      locales: withDefault(5),
    })
    // As the Document Service does with a locale that is given and is not a string.
    fake.documents(SITE_UID).update.mockImplementation((params) => {
      const { locale } = params as { locale?: unknown }
      if (locale && typeof locale !== 'string') throw new Error('Invalid locale param')
      return Promise.resolve({})
    })

    await expect(seedSiteSettings(fake.strapi)).rejects.toThrow()
    expect(fake.strapi.store.set).not.toHaveBeenCalled()
  })
})

describe('restrictThemeToSuperAdmin', () => {
  const run = (row: unknown, types?: Record<string, object>) =>
    restrictThemeToSuperAdmin(
      fakeStrapi({ db: { 'admin::permission': { findMany: [row] } }, types }).strapi
    )

  it('refuses a permission that is not an object', async () => {
    await expect(run('update')).rejects.toThrow(refused('admin::permission'))
  })

  it('refuses a listed field that is not a path', async () => {
    await expect(run({ id: 1, properties: { fields: [7] } })).rejects.toThrow(
      refused('admin::permission')
    )
  })

  it('names a component that is not registered', async () => {
    const types = { [SITE_UID]: { author: { type: 'component', component: 'site.author' } } }

    await expect(run({ id: 1, properties: null }, types)).rejects.toThrow(
      'The component site.author is not registered'
    )
  })
})

describe('copySiteSettingsToSite', () => {
  const site = { documentId: 'site' }
  const attributes = {
    logo: { type: 'media' },
    homePage: { type: 'relation' },
    seo: { type: 'component', component: 'shared.seo' },
    fediverse: { type: 'component', component: 'shared.profile' },
    defaultLocale: { type: 'enumeration' },
  }

  function run({
    values = {},
    settingRows = [{ locale: 'en' }] as unknown[],
    siteRow = site as unknown,
    rows = [{ id: 3, locale: 'en' }] as unknown[],
    created = { id: 9 } as unknown,
    joinTable = { name: 'sites_cmps' } as unknown,
    held = null as unknown,
    locales = undefined as unknown,
  }) {
    const fake = fakeStrapi({
      types: { [SITE_SETTING]: attributes, [SITE_UID]: attributes },
      components: { 'shared.seo': { attributes: {} }, 'shared.profile': { attributes: {} } },
      db: {
        [SITE_SETTING]: { findMany: settingRows },
        [SITE_UID]: { findOne: siteRow, findMany: rows },
        'shared.profile': { create: created },
      },
      documents: { [SITE_SETTING]: { findFirst: values }, [SITE_UID]: { findOne: held } },
      metadata: { fediverse: { joinTable } },
      locales,
    })
    return { fake, done: copySiteSettingsToSite(fake.strapi) }
  }

  it('refuses a default site or a row with no documentId or locale', async () => {
    await expect(run({ siteRow: { documentId: 1 } }).done).rejects.toThrow(refused(SITE_UID))
    await expect(run({ rows: ['site'] }).done).rejects.toThrow(refused(SITE_UID))
    for (const settingRows of [['row'], [{ locale: 2 }]]) {
      await expect(run({ settingRows }).done).rejects.toThrow(refused(SITE_SETTING))
    }
  })

  it('reads a settings row with no locale in the default locale', async () => {
    const { fake, done } = run({ settingRows: [{ locale: null }], values: { seo: {} } })

    await expect(done).resolves.toMatchObject({ locales: [''] })
    expect(fake.documents(SITE_SETTING).findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ locale: '' })
    )
  })

  it('goes on with a missing default locale, sorting the rows as they are stored', async () => {
    // A `null` default matches the row with no locale, which is then read first; `undefined` none.
    for (const [locale, first] of [
      [null, ''],
      [undefined, 'en'],
    ]) {
      const { fake, done } = run({
        settingRows: [{ locale: 'en' }, { locale: null }],
        values: { defaultLocale: 'es' },
        held: { defaultLocale: 'en' },
        locales: withDefault(locale),
      })

      await done

      const [read] = fake.documents(SITE_SETTING).findFirst.mock.calls[0] as [{ locale?: unknown }]
      // On the code this replaces, the row with no locale is read as `null`.
      expect(read.locale ?? '').toBe(first)
      expect(fake.documents(SITE_UID).update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { defaultLocale: 'es' } })
      )
    }
  })

  it('refuses a media that is not an object', async () => {
    for (const logo of ['logo.png', ['logo.png']]) {
      await expect(run({ values: { logo } }).done).rejects.toThrow(refused('a media'))
    }
  })

  it('refuses a relation that is not an object', async () => {
    await expect(run({ values: { homePage: 'home' } }).done).rejects.toThrow(refused('a relation'))
  })

  it('refuses a component entry that is not an object', async () => {
    const fields = { seo: { type: 'component', component: 'shared.seo' } }
    const { strapi } = fakeStrapi({
      types: { [SITE_SETTING]: fields, [SITE_UID]: fields },
      components: { 'shared.seo': { attributes: { title: { type: 'string' } } } },
      db: { [SITE_SETTING]: { findMany: [{ locale: 'en' }] }, [SITE_UID]: { findOne: site } },
      documents: { [SITE_SETTING]: { findFirst: { seo: ['title'] } } },
    })

    await expect(copySiteSettingsToSite(strapi)).rejects.toThrow(refused('a component'))
  })

  it('fails the profile when a row to fill is not an object', async () => {
    const { fake, done } = run({ values: { fediverse: { username: 'news' } } })
    // The rows are read twice: for their locales, then for their ids.
    fake
      .query(SITE_UID)
      .findMany.mockResolvedValueOnce([{ locale: 'en' }])
      .mockResolvedValueOnce(['row'])

    await expect(done).resolves.toMatchObject({ failed: ['en.fediverse'] })
  })

  it('fails the profile when the new component is not an object', async () => {
    const { done } = run({ values: { fediverse: { username: 'news' } }, created: 'component' })

    await expect(done).resolves.toMatchObject({ failed: ['en.fediverse'] })
  })

  it('fails the profile when the join table has no name', async () => {
    for (const joinTable of [{ name: 5 }, null]) {
      const { done } = run({ values: { fediverse: { username: 'news' } }, joinTable })

      await expect(done).resolves.toMatchObject({ failed: ['en.fediverse'], written: [] })
    }
  })

  it('writes the profile below the Document Service', async () => {
    const { fake, done } = run({ values: { fediverse: { username: 'news' } } })

    await expect(done).resolves.toMatchObject({ written: ['en.fediverse'], failed: [] })
    expect(fake.query(SITE_UID).update).toHaveBeenCalledWith({
      where: { id: 3 },
      data: { fediverse: 9 },
    })
  })
})
