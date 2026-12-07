import { afterEach, describe, expect, it, jest } from '@jest/globals'
import type * as harness from './strapi'
import { cleanupStrapi, setupStrapi } from './strapi'

/** A Strapi whose `hangs` step never ends; `entered` resolves once the boot is in it. */
function hangingStrapi(hangs: 'load' | 'start') {
  let enter = () => {}
  const entered = new Promise<void>((resolve) => {
    enter = resolve
  })
  const step = (name: 'load' | 'start') => async () => {
    if (name !== hangs) return
    enter()
    await new Promise<never>(() => {})
  }
  const app = {
    load: step('load'),
    start: step('start'),
    destroy: async () => {},
    db: { connection: { raw: async () => {} } },
    server: { httpServer: { close: () => {} } },
  }
  return { app, entered }
}

/** A `tests/strapi.ts` of its own that boots `app`; the one imported above keeps the real Strapi. */
function harnessFor(app: unknown): typeof harness {
  jest.resetModules()
  jest.doMock('@strapi/strapi', () => ({ createStrapi: () => app }))
  return jest.requireActual<typeof harness>('./strapi')
}

describe('the boot of Strapi in the suites', () => {
  afterEach(async () => {
    jest.useRealTimers()
    jest.dontMock('@strapi/strapi')
    await cleanupStrapi()
  })

  it('names the step a boot of Strapi was in when it passes its limit', async () => {
    // Only the limit's timer: the PostgreSQL client of the reset needs the rest.
    jest.useFakeTimers({
      doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask', 'performance', 'Date'],
    })
    for (const [hangs, step] of [
      ['load', 'createStrapi() and load()'],
      ['start', 'start()'],
    ] as const) {
      const { app, entered } = hangingStrapi(hangs)
      const boots = harnessFor(app)
      const failure = expect(boots.setupStrapi()).rejects.toThrow(
        `The boot of Strapi passed its limit of 50000 ms in step: ${step}`
      )
      await entered
      jest.advanceTimersByTime(50_000)
      await failure
      await boots.cleanupStrapi()
    }
  })

  // The pragma exists on SQLite only.
  ;(process.env.TEST_DATABASE_URL ? it.skip : it)(
    'does not wait for the disk on each write of a test database',
    async () => {
      const strapi = await setupStrapi()
      expect(await strapi.db.connection.raw('PRAGMA synchronous')).toEqual([{ synchronous: 0 }])
    }
  )
})
