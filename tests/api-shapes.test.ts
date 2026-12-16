/**
 * What `src/api/` does with a value that does not have the shape it reads: from a request, from
 * Umami, from a row of the database or from a service of Strapi. A real Strapi does not hand out
 * the wrong shapes, so a case swaps the member it reads for the length of its run.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, jest } from '@jest/globals'
import { fetchPathVisitors, fetchWebsiteTotals } from '../src/api/article-stat/utils/umami-client'
import { checkArticleCitations } from '../src/api/article/utils/check-citations'
import { assertReferencesValid, citationOrder } from '../src/api/article/utils/citations'
import { blocksToPlainText } from '../src/api/article/utils/plain-text'
import {
  ARTICLE_STAT_UID,
  ARTICLE_UID,
  SITE_SETTING_UID,
  SUBSCRIBER_UID,
} from '../src/constants/uids'
import { callMethod } from '../src/utils/shape'
import { cleanupStrapi, setupStrapi } from './strapi'

const UMAMI = {
  url: 'http://umami.test',
  websiteId: 'site-1',
  apiKey: 'umami_test',
  syncCron: '0 * * * *',
  publicUrl: '',
}
const RANGE = { startAt: 0, endAt: 1 }

const call = (target: unknown, name: string, ...args: unknown[]): unknown =>
  callMethod(target, name, 'the test', ...args)

/** Answers every request with `body`, as Umami would with its JSON. */
function umamiAnswers(body: unknown): void {
  jest
    .spyOn(globalThis, 'fetch')
    .mockImplementation(() => Promise.resolve(new Response(JSON.stringify(body))))
}

/** A member of an object to swap, and what it holds while the case runs. */
type Swap = [target: object, key: string, value: unknown]

/** Sets every member of `swaps`, a getter included, while `run` runs. */
async function swapped(swaps: Swap[], run: () => Promise<void>): Promise<void> {
  const before = swaps.map(([target, key]) => Object.getOwnPropertyDescriptor(target, key))
  for (const [target, key, value] of swaps) {
    Object.defineProperty(target, key, { value, configurable: true, writable: true })
  }
  try {
    await run()
  } finally {
    for (const [index, [target, key]] of swaps.entries()) {
      const own = before[index]
      if (own) Object.defineProperty(target, key, own)
      else Reflect.deleteProperty(target, key)
    }
  }
}

/** `strapi.db.query` with other rows for one type, which takes no writes, while `run` runs. */
async function withRows(uid: string, rows: unknown[], run: () => Promise<void>): Promise<void> {
  const query = strapi.db.query.bind(strapi.db)
  const write = () => Promise.resolve(null)
  const repository = {
    findMany: () => Promise.resolve(rows),
    create: write,
    update: write,
    deleteMany: write,
  }
  const faked = (asked: string) => (asked === uid ? repository : query(asked))
  await swapped([[strapi.db, 'query', faked]], run)
}

afterEach(() => {
  jest.restoreAllMocks()
})

describe('the body of an article', () => {
  it.each([
    ['shared.rich-text', 'body', 'a block body'],
    ['shared.quote', 'body', 'a block body'],
    ['shared.quote', 'title', 'a block title'],
    ['shared.playground', 'caption', 'a block caption'],
  ])('plain text refuses a %s whose %s is not a string', (component, field, source) => {
    expect(() => blocksToPlainText([{ __component: component, [field]: 5 }])).toThrow(
      `unexpected shape of ${source}`
    )
  })

  it('citations refuse a body that is not a string', () => {
    expect(() => citationOrder([{ __component: 'shared.rich-text', body: 5 }])).toThrow(
      'unexpected shape of a block body'
    )
  })

  it('skips what is not a block and ignores a reference that is not an object', () => {
    const blocks = [null, undefined, 'text', 5, []]
    expect(citationOrder(blocks)).toEqual([])
    expect(blocksToPlainText(blocks)).toBe('')
    expect(() => {
      assertReferencesValid([blocks], [null, 'text', 5, []])
    }).not.toThrow()
  })

  it('quotes a malformed value of a reference that is not a string, as before', () => {
    expect(() => {
      assertReferencesValid([], [{ key: ['A'] }])
    }).toThrow('Reference key "A" must be')
  })
})

describe('the answers of Umami', () => {
  it('refuses totals that are null', async () => {
    umamiAnswers(null)
    await expect(fetchWebsiteTotals(UMAMI, RANGE)).rejects.toThrow(
      'unexpected shape of the Umami answer'
    )
  })

  it('refuses metrics that cannot be read row by row', async () => {
    umamiAnswers({ x: '/', y: 1 })
    await expect(fetchPathVisitors(UMAMI, RANGE)).rejects.toThrow(
      'unexpected shape of the Umami metrics'
    )
  })

  it('refuses a row that is null', async () => {
    umamiAnswers([null])
    await expect(fetchPathVisitors(UMAMI, RANGE)).rejects.toThrow(
      'unexpected shape of the Umami answer'
    )
  })

  it('reads a value without the fields as empty, as before', async () => {
    umamiAnswers(7)
    await expect(fetchWebsiteTotals(UMAMI, RANGE)).resolves.toEqual({ visitors: 0, pageviews: 0 })
    umamiAnswers([7])
    await expect(fetchPathVisitors(UMAMI, RANGE)).resolves.toMatchObject([{ visitors: 0 }])
    umamiAnswers('')
    await expect(fetchPathVisitors(UMAMI, RANGE)).resolves.toEqual([])
  })
})

describe('what Strapi answers', () => {
  beforeAll(async () => {
    await setupStrapi()
  })

  afterAll(async () => {
    await cleanupStrapi()
  })

  it.each([
    ['search', 'the article search', { query: { q: 'abc' } }],
    ['drafts', 'the pending drafts', { query: {}, set: () => {} }],
  ])('article %s refuses a service that does not answer a list', async (action, source, ctx) => {
    await swapped(
      [[strapi.service(ARTICLE_UID), action, () => Promise.resolve('rows')]],
      async () => {
        await expect(call(strapi.controller(ARTICLE_UID), action, ctx)).rejects.toThrow(
          `unexpected shape of ${source}`
        )
      }
    )
  })

  it.each([
    [ARTICLE_UID, 'search', 'the article service', { query: { q: 'abc' } }],
    [ARTICLE_UID, 'drafts', 'the article service', { query: {} }],
    [ARTICLE_STAT_UID, 'popular', 'the article-stat service', { query: {} }],
    [ARTICLE_STAT_UID, 'summary', 'the article-stat service', {}],
  ] as const)('%s refuses a service without %s', async (uid, action, source, ctx) => {
    await swapped([[strapi.service(uid), action, undefined]], async () => {
      await expect(call(strapi.controller(uid), action, ctx)).rejects.toThrow(
        `unexpected shape of ${source}`
      )
    })
  })

  it('most read articles refuse an answer that is not an object', async () => {
    const service = strapi.service(ARTICLE_STAT_UID)
    await swapped([[service, 'popular', () => Promise.resolve(null)]], async () => {
      await expect(
        call(strapi.controller(ARTICLE_STAT_UID), 'popular', { query: {} })
      ).rejects.toThrow('unexpected shape of the article-stat service')
    })
  })

  it('the subscriber lookup refuses a service without findOneBy', async () => {
    await swapped([[strapi.service(SUBSCRIBER_UID), 'findOneBy', undefined]], async () => {
      const ctx = { request: { body: { field: 'email', value: 'reader@example.com' } } }
      await expect(call(strapi.controller(SUBSCRIBER_UID), 'lookup', ctx)).rejects.toThrow(
        'unexpected shape of the subscriber service'
      )
    })
  })

  it.each([
    [ARTICLE_UID, 'a short query', 'search', { query: { q: 'a' } }],
    [ARTICLE_UID, 'a long query', 'search', { query: { q: 'a'.repeat(201) } }],
    [ARTICLE_UID, 'an unknown locale', 'search', { query: { q: 'abc', locale: 'zz' } }],
    [ARTICLE_STAT_UID, 'an unknown period', 'popular', { query: { period: '7d' } }],
    [SUBSCRIBER_UID, 'a bad body', 'lookup', { request: { body: {} } }],
  ] as const)('%s refuses a context without badRequest for %s', async (uid, _why, action, ctx) => {
    await expect(call(strapi.controller(uid), action, ctx)).rejects.toThrow(
      'unexpected shape of the request context'
    )
  })

  /** The steps of `GET /api/site-setting`, each answering enough for the next one. */
  function settingsSteps(entity: unknown): Swap[] {
    const controller = strapi.controller(SITE_SETTING_UID)
    return [
      [controller, 'validateQuery', () => Promise.resolve()],
      [controller, 'sanitizeQuery', () => Promise.resolve({})],
      [strapi.service(SITE_SETTING_UID), 'find', () => Promise.resolve(entity)],
      [controller, 'sanitizeOutput', () => Promise.resolve(entity)],
    ]
  }

  it.each(['validateQuery', 'sanitizeQuery', 'sanitizeOutput', 'transformResponse'])(
    'the site settings refuse a controller without %s',
    async (helper) => {
      const controller = strapi.controller(SITE_SETTING_UID)
      await swapped(settingsSteps({}), async () => {
        await swapped([[controller, helper, undefined]], async () => {
          await expect(call(controller, 'find', {})).rejects.toThrow(
            'unexpected shape of the site-setting controller'
          )
        })
      })
    }
  )

  it('the site settings refuse a service without find', async () => {
    await swapped(settingsSteps({}), async () => {
      await swapped([[strapi.service(SITE_SETTING_UID), 'find', undefined]], async () => {
        await expect(call(strapi.controller(SITE_SETTING_UID), 'find', {})).rejects.toThrow(
          'unexpected shape of the site-setting service'
        )
      })
    })
  })

  it('the site settings refuse a context without notFound', async () => {
    await swapped(settingsSteps(null), async () => {
      await expect(call(strapi.controller(SITE_SETTING_UID), 'find', {})).rejects.toThrow(
        'unexpected shape of the request context'
      )
    })
  })

  const withoutDefaultLocale = (run: () => Promise<void>) =>
    swapped([[strapi.plugin('i18n').service('locales'), 'getDefaultLocale', undefined]], run)

  it('most read articles refuse a locales service without the default locale', async () => {
    await withoutDefaultLocale(async () => {
      await expect(call(strapi.service(ARTICLE_STAT_UID), 'popular')).rejects.toThrow(
        "unexpected shape of the i18n plugin's locales"
      )
    })
  })

  it('citations refuse a locales service without the default locale', async () => {
    await withoutDefaultLocale(async () => {
      await expect(checkArticleCitations(strapi, { data: { blocks: [] } })).rejects.toThrow(
        "unexpected shape of the i18n plugin's locales"
      )
    })
  })

  it.each(['popular', 'summary', 'sync'])(
    '%s refuses a statistics row that is not an object',
    async (method) => {
      umamiAnswers([])
      await swapped([[strapi.config, 'get', () => UMAMI]], async () => {
        await withRows(ARTICLE_STAT_UID, [null], async () => {
          await expect(call(strapi.service(ARTICLE_STAT_UID), method)).rejects.toThrow(
            `unexpected shape of ${ARTICLE_STAT_UID}`
          )
        })
      })
    }
  )

  it('citations refuse an article row that is not an object', async () => {
    await withRows(ARTICLE_UID, [null], async () => {
      await expect(
        checkArticleCitations(strapi, { documentId: 'a', data: { blocks: [] } })
      ).rejects.toThrow(`unexpected shape of ${ARTICLE_UID}`)
    })
  })

  it('the sync refuses a published article row that is not an object', async () => {
    umamiAnswers([])
    await swapped([[strapi.config, 'get', () => UMAMI]], async () => {
      await withRows(ARTICLE_UID, [null], async () => {
        await expect(call(strapi.service(ARTICLE_STAT_UID), 'sync')).rejects.toThrow(
          `unexpected shape of ${ARTICLE_UID}`
        )
      })
    })
  })

  const stat = { articleDocumentId: 'a', articleLocale: 'en', views30d: 3, syncedAt: 5 }

  it('the summary refuses a title row that is not an object', async () => {
    await withRows(ARTICLE_STAT_UID, [stat], async () => {
      await withRows(ARTICLE_UID, [null], async () => {
        await expect(call(strapi.service(ARTICLE_STAT_UID), 'summary')).rejects.toThrow(
          `unexpected shape of ${ARTICLE_UID}`
        )
      })
    })
  })

  /** `strapi.documents` answering `answer` to every `findMany`, while `run` runs. */
  const withDocuments = (answer: (params: unknown) => unknown[], run: () => Promise<void>) =>
    swapped(
      [
        [
          strapi,
          'documents',
          () => ({ findMany: (params: unknown) => Promise.resolve(answer(params)) }),
        ],
      ],
      run
    )

  const stored = { articleDocumentId: 'a', articleLocale: 'en', views30d: '3', syncedAt: 5 }

  it('the summary passes on the stored values as they come', async () => {
    const row = { ...stored, articleDocumentId: 7, articleLocale: 8 }
    await withRows(ARTICLE_STAT_UID, [row], async () => {
      await withRows(ARTICLE_UID, [{ documentId: 7, locale: 8, title: 5 }], async () => {
        await expect(call(strapi.service(ARTICLE_STAT_UID), 'summary')).resolves.toMatchObject({
          top: [{ documentId: 7, locale: 8, title: 5, views30d: '3' }],
          syncedAt: 5,
        })
      })
    })
  })

  it('most read articles pass on the stored values as they come', async () => {
    await withRows(ARTICLE_STAT_UID, [stored], async () => {
      await withDocuments(
        () => [{ documentId: 'a', title: 'A' }],
        async () => {
          await expect(call(strapi.service(ARTICLE_STAT_UID), 'popular')).resolves.toMatchObject({
            data: [{ documentId: 'a', title: 'A', views: '3' }],
            syncedAt: 5,
          })
        }
      )
    })
  })

  it('most read articles ask for the default locale when none is stored', async () => {
    const asked: unknown[] = []
    const locales = strapi.plugin('i18n').service('locales')
    await swapped([[locales, 'getDefaultLocale', () => Promise.resolve(null)]], async () => {
      await withRows(ARTICLE_STAT_UID, [{ ...stored, articleLocale: null }], async () => {
        await withDocuments(
          (params) => {
            asked.push(params)
            return []
          },
          async () => {
            await call(strapi.service(ARTICLE_STAT_UID), 'popular')
          }
        )
      })
    })
    expect(asked).toMatchObject([{ locale: '' }])
  })

  it('a published version without a date counts as older than its draft, as before', async () => {
    const version = { documentId: 'a', locale: 'en', publishedAt: null }
    await withDocuments(
      (params) =>
        JSON.stringify(params).includes('"status":"draft"')
          ? [{ ...version, updatedAt: '2026-01-01T00:00:00.000Z' }]
          : [{ ...version, updatedAt: null }],
      async () => {
        await expect(call(strapi.service(ARTICLE_UID), 'drafts')).resolves.toMatchObject([
          { documentId: 'a', state: 'modified' },
        ])
      }
    )
  })

  it('a published version whose date is undefined leaves its draft out, as before', async () => {
    const version = { documentId: 'a', locale: 'en', publishedAt: null }
    await withDocuments(
      (params) =>
        JSON.stringify(params).includes('"status":"draft"')
          ? [{ ...version, updatedAt: '2026-01-01T00:00:00.000Z' }]
          : [version],
      async () => {
        await expect(call(strapi.service(ARTICLE_UID), 'drafts')).resolves.toEqual([])
      }
    )
  })
})
