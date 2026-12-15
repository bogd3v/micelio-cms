/**
 * What the other boot migrations (tokens, authors, categories, demo, roles, blocks, galleries,
 * prose, hashes) do with an answer of Strapi that lacks what they read. A fake Strapi answers
 * them, since a real one does not hand out these shapes. Each case is one a boot already failed
 * on: the migrations now say which source had the wrong shape.
 */
import { afterAll, beforeAll, describe, expect, it, jest } from '@jest/globals'
import type { Core } from '@strapi/strapi'
import { SITE_UID } from '@micelio/strapi-plugin-core/strapi-server'
import { ensureEnvToken, type EnvToken } from '../src/migrations/api-tokens'
import { backfillArticlePlainText } from '../src/migrations/article-plain-text'
import { ensureAuthorLocales } from '../src/migrations/author-locales'
import { fillBlockIds } from '../src/migrations/block-ids'
import { backfillCommentLocale } from '../src/migrations/comment-locale'
import { consolidateCategories } from '../src/migrations/consolidate-categories'
import { seedDemoContent } from '../src/migrations/demo-seed'
import { ensureEditorRole } from '../src/migrations/editor-role'
import { migrateFediverseHeader } from '../src/migrations/fediverse-header'
import { migrateGallerySlider } from '../src/migrations/gallery-slider'
import { hashSubscriberTokens } from '../src/migrations/hash-subscriber-tokens'
import { hashUserTokens } from '../src/migrations/hash-user-tokens'
import { reportNewsletterConsent } from '../src/migrations/newsletter-consent'
import { migrateRichTextToProse } from '../src/migrations/prose'
import { grantPublicTagPermissions } from '../src/migrations/public-tag-permissions'
import { ensureRateLimitTable } from '../src/migrations/rate-limit-table'
import { migrateSliderItems } from '../src/migrations/slider-items'
import { revokeSubscriberPermissions } from '../src/migrations/subscriber-permissions'

const TOKEN = 'admin::api-token'
const ENCRYPTION = 'admin::encryption'
const ARTICLE = 'api::article.article'
const AUTHOR = 'api::author.author'
const CATEGORY = 'plugin::micelio.category'
const PAGE = 'api::page.page'
const ROLE = 'plugin::users-permissions.role'
const PERMISSION = 'plugin::users-permissions.permission'
const PERMISSIONS_SERVICE = 'plugin::users-permissions.users-permissions'
const SUBSCRIBER = 'api::subscriber.subscriber'
const USER = 'plugin::users-permissions.user'
const GALLERY = 'section.gallery'
const SLIDER = 'shared.slider'
const SLIDE = 'shared.slide'
const LOCALES_SERVICE = "the i18n plugin's locales service"
const UPLOAD_SERVICE = "the upload plugin's upload service"
const RELATIONS = 'files_related_mph'

type Methods = Record<string, unknown>

interface Fake {
  /** What `db.query(uid)` answers, by uid and method. `findMany` answers once, then nothing. */
  db?: Record<string, Methods>
  /** What `documents(uid)` answers, by uid and method. */
  documents?: Record<string, Methods>
  /** `service(uid)`, by uid. */
  services?: Record<string, unknown>
  /** The i18n plugin's locales service. */
  locales?: unknown
  /** The upload plugin's upload service. */
  upload?: unknown
  /** The attributes of `db.metadata.get(uid)`, by uid. */
  metadata?: Record<string, Record<string, unknown>>
  /** What a query of the connection answers, by table. */
  tables?: Record<string, unknown>
  /** What a query of a transaction answers, by table. */
  transaction?: Record<string, unknown>
}

const LOCALES = {
  getDefaultLocale: () => Promise.resolve('en'),
  find: () => Promise.resolve([{ code: 'en' }, { code: 'es' }]),
  findByCode: () => Promise.resolve({ code: 'en' }),
}

/** A query builder that resolves to `answer`, whatever is chained on it. */
function builder(answer: unknown) {
  const chain: Record<string, unknown> = {}
  const query = Object.assign(Promise.resolve(answer), chain)
  const methods = [
    'distinct',
    'select',
    'join',
    'where',
    'whereIn',
    'whereNotNull',
    'whereRaw',
    'orderBy',
    'first',
    'update',
    'delete',
  ]
  for (const method of methods) Reflect.set(query, method, () => query)
  return query
}

/** A method that resolves to `value`. */
const answers = (value: unknown) =>
  jest.fn<(...args: unknown[]) => Promise<unknown>>().mockResolvedValue(value)

function repository(answered: Methods) {
  const has = (method: string, fallback: unknown) =>
    method in answered ? answered[method] : fallback
  const findMany = answers([])
  if ('findMany' in answered) findMany.mockResolvedValueOnce(answered.findMany)
  return {
    findMany,
    findOne: answers(has('findOne', null)),
    findFirst: answers(has('findFirst', null)),
    create: answers(has('create', { id: 9, documentId: 'made' })),
    update: answers({}),
    updateMany: answers({ count: 0 }),
    delete: answers({}),
    deleteMany: answers({}),
    count: answers(0),
  }
}

function fakeStrapi(fake: Fake = {}) {
  const connection = (answered: Record<string, unknown> = {}) =>
    Object.assign((table: string) => builder(answered[table] ?? []), {
      raw: () => Promise.resolve(),
    })
  const repositories = new Map<string, ReturnType<typeof repository>>()
  const documents = new Map<string, ReturnType<typeof repository>>()
  const cached = (
    made: Map<string, ReturnType<typeof repository>>,
    answered: Record<string, Methods> | undefined,
    uid: string
  ) => {
    const found = made.get(uid) ?? repository(answered?.[uid] ?? {})
    made.set(uid, found)
    return found
  }
  const strapi = {
    db: {
      query: (uid: string) => cached(repositories, fake.db, uid),
      connection: connection(fake.tables),
      metadata: {
        get: (uid: string) => ({ tableName: uid, attributes: fake.metadata?.[uid] ?? {} }),
      },
      transaction: (run: (context: object) => Promise<void>) =>
        run({ trx: connection(fake.transaction) }),
    },
    documents: (uid: string) => cached(documents, fake.documents, uid),
    service: (uid: string) => fake.services?.[uid],
    plugin: (name: string) => ({
      service: () => (name === 'upload' ? fake.upload : (fake.locales ?? LOCALES)),
    }),
    store: Object.assign(() => ({}), { get: answers(null), set: answers(undefined) }),
    log: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
  }
  return {
    strapi: strapi as unknown as Core.Strapi,
    written: (uid: string) => cached(documents, fake.documents, uid).update,
  }
}

const refused = (source: string) => `unexpected shape of ${source}`

const saved = { ...process.env }

beforeAll(() => {
  process.env.SHAPES_TOKEN = 'k'.repeat(32)
  process.env.MICELIO_DEMO = 'true'
})

afterAll(() => {
  process.env = { ...saved }
})

/** A test name, the migration, what Strapi answers and the source the refusal names. */
type Case = [string, (strapi: Core.Strapi) => Promise<unknown>, Fake, string]

const TOKEN_DEFINITION: EnvToken = {
  env: 'SHAPES_TOKEN',
  name: 'shapes',
  description: 'shapes',
  permissions: ['a'],
}
const envToken = (strapi: Core.Strapi) => ensureEnvToken(strapi, TOKEN_DEFINITION)

const encryption = { encrypt: () => 'encrypted' }
const tokenService = {
  hash: () => 'hashed',
  getByName: () => Promise.resolve(null),
  create: () => Promise.resolve({ id: 1 }),
}
const withTokens = (tokens: unknown) => ({ [TOKEN]: tokens, [ENCRYPTION]: encryption })
const storedToken = (row: unknown): Fake => ({
  services: withTokens({ ...tokenService, getByName: () => Promise.resolve({ id: 5 }) }),
  db: { [TOKEN]: { findOne: row } },
})
const tokenRow = { id: 5, type: 'custom', accessKey: 'hashed' }

const link = {
  name: 'links',
  joinColumn: { name: 'from_id' },
  inverseJoinColumn: { name: 'to_id' },
}
const authorRelation = (relation: unknown): Fake => ({
  metadata: { [ARTICLE]: { author: relation } },
})

const categoryRelation: Fake = { metadata: { [ARTICLE]: { category: { joinTable: link } } } }
const privacy = {
  id: 1,
  documentId: 'privacy',
  locale: 'en',
  name: 'Privacy',
  slug: 'privacidad',
  description: '',
  featured: true,
  order: 1,
}
const categories = (rows: unknown[], more: Fake = {}): Fake => ({
  ...categoryRelation,
  ...more,
  db: { [CATEGORY]: { findMany: rows }, [SITE_UID]: { findOne: { id: 1 } } },
})

/** A demo instance with a default site, so the first thing it writes is the logo. */
const demoWithSite = (upload: unknown): Fake => ({
  db: { [SITE_UID]: { findOne: { id: 1, documentId: 'site' } } },
  upload,
})

const morph = { idColumn: { name: 'cmp_id' }, typeColumn: { name: 'component_type' } }
const zone = { joinTable: { name: 'zone', morphColumn: morph } }
const zoned = (slider: unknown, more: Methods = {}): Fake => ({
  metadata: { [ARTICLE]: { blocks: zone }, 'api::about.about': { blocks: zone } },
  tables: { zone: [{ id: 1, component: 3 }] },
  db: { [SLIDER]: { findOne: slider }, ...more },
})

const pageZone = {
  joinTable: { name: 'zone', joinColumn: { name: 'entity_id' }, morphColumn: morph },
}
const sections = (joinTable: unknown): Fake => ({ metadata: { [PAGE]: { sections: joinTable } } })
const retired = { id: 1, component: 2, type: 'section.rich-text' }
const retiredPage = (links: unknown[], more: Fake = {}): Fake => ({
  ...sections(pageZone),
  tables: { zone: [{ entity_id: 1 }] },
  transaction: { zone: links },
  ...more,
})

/** One test per case: the migration refuses what the fake answers, naming the source. */
function run(cases: Case[]): void {
  for (const [name, migrate, fake, source] of cases) {
    it(name, async () => {
      await expect(migrate(fakeStrapi(fake).strapi)).rejects.toThrow(refused(source))
    })
  }
}

describe('ensureEnvToken', () => {
  run([
    ['refuses a token service that cannot hash', envToken, { services: withTokens({}) }, TOKEN],
    [
      'refuses an encryption service that cannot encrypt',
      envToken,
      { services: { [TOKEN]: tokenService, [ENCRYPTION]: {} } },
      ENCRYPTION,
    ],
    [
      'refuses a token service that cannot look a token up',
      envToken,
      { services: withTokens({ hash: tokenService.hash }) },
      TOKEN,
    ],
    [
      'refuses a token service that cannot create a token',
      envToken,
      { services: withTokens({ ...tokenService, create: undefined }) },
      TOKEN,
    ],
    [
      'refuses a created token that answers nothing',
      envToken,
      { services: withTokens({ ...tokenService, create: () => Promise.resolve(null) }) },
      TOKEN,
    ],
    ['refuses a stored token that cannot be read', envToken, storedToken(null), TOKEN],
    [
      'refuses permissions that are not a list',
      envToken,
      storedToken({ ...tokenRow, permissions: 'a' }),
      TOKEN,
    ],
    [
      'refuses a permission that is null',
      envToken,
      storedToken({ ...tokenRow, permissions: [null] }),
      TOKEN,
    ],
    [
      'refuses a token service that cannot update a token',
      envToken,
      storedToken({ ...tokenRow, permissions: [] }),
      TOKEN,
    ],
  ])
})

describe('the rows the other migrations read', () => {
  run([
    [
      'refuses an article row that is null',
      backfillArticlePlainText,
      { db: { [ARTICLE]: { findMany: [null] } } },
      ARTICLE,
    ],
    [
      'refuses an author row that is null',
      ensureAuthorLocales,
      { db: { [AUTHOR]: { findMany: [null] } } },
      AUTHOR,
    ],
    ['refuses an author relation with no metadata', ensureAuthorLocales, {}, ARTICLE],
    [
      'refuses an author relation with no join table',
      ensureAuthorLocales,
      authorRelation({}),
      ARTICLE,
    ],
    [
      'refuses an author join table with no columns',
      ensureAuthorLocales,
      authorRelation({ joinTable: { name: 'links' } }),
      ARTICLE,
    ],
    [
      'refuses an author link that is null',
      ensureAuthorLocales,
      { ...authorRelation({ joinTable: link }), tables: { links: [null] } },
      'links',
    ],
    [
      'refuses a block row that is null',
      fillBlockIds,
      { db: { 'section.hero': { findMany: [null, { id: 1 }] } } },
      'section.hero',
    ],
    [
      'refuses a locales service that cannot tell the comments their locale',
      backfillCommentLocale,
      { locales: {} },
      LOCALES_SERVICE,
    ],
    [
      'refuses an editor role that was not created',
      ensureEditorRole,
      { db: { [ROLE]: { create: null } } },
      ROLE,
    ],
    [
      'refuses an editor permission that is null',
      ensureEditorRole,
      { db: { [PERMISSION]: { findMany: [null] } } },
      PERMISSION,
    ],
    [
      'refuses a public tag permission that is null',
      grantPublicTagPermissions,
      { db: { [ROLE]: { findOne: { id: 1 } }, [PERMISSION]: { findMany: [null] } } },
      PERMISSION,
    ],
    [
      'refuses a subscriber permission that is null',
      revokeSubscriberPermissions,
      { db: { [PERMISSION]: { findMany: [null] } } },
      PERMISSION,
    ],
    [
      'refuses a permissions service that cannot initialize',
      revokeSubscriberPermissions,
      { db: { [PERMISSION]: { findMany: [{ id: 1 }] } } },
      PERMISSIONS_SERVICE,
    ],
    [
      'refuses a subscriber row that is null',
      hashSubscriberTokens,
      { db: { [SUBSCRIBER]: { findMany: [null, { id: 1 }] } } },
      SUBSCRIBER,
    ],
    [
      'refuses a user row that is null',
      hashUserTokens,
      { db: { [USER]: { findMany: [null, { id: 1 }] } } },
      USER,
    ],
    [
      'refuses a newsletter row that is null',
      reportNewsletterConsent,
      { db: { 'section.newsletter': { findMany: [null, { id: 1 }] } } },
      'section.newsletter',
    ],
    [
      'refuses a header relation with no locales service to place it',
      migrateFediverseHeader,
      {
        db: { 'api::global.global': { findOne: { id: 1 } } },
        tables: { [RELATIONS]: { file_id: 2 } },
        locales: {},
      },
      LOCALES_SERVICE,
    ],
    [
      'refuses a slider row that is null',
      migrateSliderItems,
      { db: { [SLIDER]: { findMany: [null, { id: 1 }] } } },
      SLIDER,
    ],
    [
      'refuses a slider file that is null',
      migrateSliderItems,
      { db: { [SLIDER]: { findMany: [{ id: 1, files: [null] }] } } },
      SLIDER,
    ],
    [
      'refuses a slide that was not created',
      migrateSliderItems,
      {
        db: { [SLIDER]: { findMany: [{ id: 1, files: [{ id: 2 }] }] }, [SLIDE]: { create: null } },
      },
      SLIDE,
    ],
  ])
})

describe('consolidateCategories', () => {
  run([
    ['refuses a category relation with no metadata', consolidateCategories, {}, ARTICLE],
    [
      'refuses a category join table with no columns',
      consolidateCategories,
      { metadata: { [ARTICLE]: { category: { joinTable: { name: 'links' } } } } },
      ARTICLE,
    ],
    [
      'refuses a locales service that cannot tell the default locale',
      consolidateCategories,
      categories([], { locales: {} }),
      LOCALES_SERVICE,
    ],
    [
      'refuses a locales service that cannot list the locales',
      consolidateCategories,
      categories([], { locales: { getDefaultLocale: LOCALES.getDefaultLocale } }),
      LOCALES_SERVICE,
    ],
    [
      'refuses locales that are not a list',
      consolidateCategories,
      categories([], { locales: { ...LOCALES, find: () => Promise.resolve('en') } }),
      LOCALES_SERVICE,
    ],
    [
      'refuses a locale that is null',
      consolidateCategories,
      categories([], { locales: { ...LOCALES, find: () => Promise.resolve([null]) } }),
      LOCALES_SERVICE,
    ],
    ['refuses a category row that is null', consolidateCategories, categories([null]), CATEGORY],
    [
      'refuses a category slug that is not text',
      consolidateCategories,
      categories([{ ...privacy, slug: 7 }]),
      CATEGORY,
    ],
    [
      'refuses a category that was not created',
      consolidateCategories,
      { ...categories([privacy]), documents: { [CATEGORY]: { create: null } } },
      CATEGORY,
    ],
    [
      'refuses a category link that is null',
      consolidateCategories,
      categories([privacy], { tables: { links: [null] } }),
      'links',
    ],
  ])
})

describe('seedDemoContent', () => {
  run([
    [
      'refuses a locales service that cannot find a locale',
      seedDemoContent,
      { locales: {} },
      LOCALES_SERVICE,
    ],
    [
      'refuses a locales service that cannot add a locale',
      seedDemoContent,
      { locales: { findByCode: () => Promise.resolve(null) } },
      LOCALES_SERVICE,
    ],
    [
      'refuses a demo entry that was not created',
      seedDemoContent,
      {
        db: { [SITE_UID]: { findOne: { id: 1 } } },
        documents: { [CATEGORY]: { create: null } },
      },
      CATEGORY,
    ],
    [
      'refuses an upload service that cannot upload',
      seedDemoContent,
      demoWithSite({}),
      UPLOAD_SERVICE,
    ],
    [
      'refuses an upload answer that is not a list',
      seedDemoContent,
      demoWithSite({ upload: () => Promise.resolve({}) }),
      UPLOAD_SERVICE,
    ],
    [
      'refuses an uploaded file that is null',
      seedDemoContent,
      demoWithSite({ upload: () => Promise.resolve([null]) }),
      UPLOAD_SERVICE,
    ],
  ])
})

describe('migrateGallerySlider', () => {
  run([
    [
      'refuses a gallery row that is null',
      migrateGallerySlider,
      { db: { [GALLERY]: { findMany: [null, { id: 1 }] } } },
      GALLERY,
    ],
    [
      'refuses a gallery image that is null',
      migrateGallerySlider,
      { db: { [GALLERY]: { findMany: [{ id: 1, images: [null] }] } } },
      SLIDE,
    ],
    [
      'refuses a gallery slide that was not created',
      migrateGallerySlider,
      {
        db: {
          [GALLERY]: { findMany: [{ id: 1, images: [{ id: 2 }] }] },
          [SLIDE]: { create: null },
        },
      },
      SLIDE,
    ],
    ['refuses a zone with no metadata', migrateGallerySlider, {}, ARTICLE],
    [
      'refuses a zone join table with no component columns',
      migrateGallerySlider,
      { metadata: { [ARTICLE]: { blocks: { joinTable: { name: 'zone' } } } } },
      ARTICLE,
    ],
    [
      'refuses a zone link that is null',
      migrateGallerySlider,
      { ...zoned(null), tables: { zone: [null] } },
      'zone',
    ],
    [
      'refuses slider items that are not a list',
      migrateGallerySlider,
      zoned({ id: 3, items: 'x' }),
      SLIDER,
    ],
    [
      'refuses a slider item that is null',
      migrateGallerySlider,
      zoned({ id: 3, items: [null] }),
      SLIDE,
    ],
    [
      'refuses slider files that are not a list',
      migrateGallerySlider,
      zoned({ id: 3, files: 'x' }),
      SLIDER,
    ],
    [
      'refuses a file of a slider of the zone that is null',
      migrateGallerySlider,
      zoned({ id: 3, files: [null] }),
      SLIDER,
    ],
    [
      'refuses a gallery that was not created from a slider',
      migrateGallerySlider,
      zoned({ id: 3 }, { [GALLERY]: { create: null } }),
      GALLERY,
    ],
  ])
})

describe('migrateRichTextToProse', () => {
  run([
    ['refuses a sections zone with no metadata', migrateRichTextToProse, {}, PAGE],
    [
      'refuses a sections join table with no columns',
      migrateRichTextToProse,
      sections({ joinTable: { name: 'zone' } }),
      PAGE,
    ],
    [
      'refuses a sections join table with no component columns',
      migrateRichTextToProse,
      sections({ joinTable: { name: 'zone', joinColumn: { name: 'entity_id' } } }),
      PAGE,
    ],
    [
      'refuses a sections row that is null',
      migrateRichTextToProse,
      { ...sections(pageZone), tables: { zone: [null] } },
      'zone',
    ],
    ['refuses a sections link that is null', migrateRichTextToProse, retiredPage([null]), 'zone'],
    [
      'refuses a prose entry that was not created',
      migrateRichTextToProse,
      retiredPage([retired], { db: { 'shared.rich-text': { create: null } } }),
      'shared.rich-text',
    ],
  ])
})

describe('what the migrations accept as before', () => {
  it('gives an author row with no documentId on as it is stored', async () => {
    const row = { documentId: null, locale: 'en', name: 'Ada', email: null, avatar: { id: 3 } }
    const { strapi, written } = fakeStrapi({
      ...authorRelation({ joinTable: link }),
      db: { [AUTHOR]: { findMany: [row] } },
    })

    await expect(ensureAuthorLocales(strapi)).resolves.toEqual({ created: 1, relinked: 0 })
    expect(written(AUTHOR)).toHaveBeenCalledWith({
      documentId: null,
      locale: 'es',
      data: { name: 'Ada', email: null, avatar: 3 },
    })
  })
})

describe('ensureRateLimitTable', () => {
  const rejecting = (error: unknown) =>
    ({
      config: { get: () => ({ enabled: true, store: 'database' }) },
      db: {
        dialect: { client: 'postgres' },
        getSchemaName: () => '',
        getSchemaConnection: () => ({ hasTable: () => Promise.resolve(false) }),
        connection: { raw: () => Promise.reject(error) },
      },
    }) as unknown as Core.Strapi

  it('refuses a thrown value that is null', async () => {
    await expect(ensureRateLimitTable(rejecting(null))).rejects.toThrow(
      refused('what creating the rate limit table threw')
    )
  })

  it('takes a table another instance created first as done', async () => {
    await expect(ensureRateLimitTable(rejecting({ code: '42P07' }))).resolves.toBe(false)
  })
})
