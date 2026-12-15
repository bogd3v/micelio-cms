import { describe, it, expect } from '@jest/globals'
import type { Core } from '@strapi/strapi'
import isEditor from '../src/policies/is-editor'

// The policy runs on a context Strapi builds. What `state` holds decides: an
// editor passes, anything else, including a state that is not an object, is refused.

describe('is-editor policy', () => {
  const host = { log: { info: () => undefined, warn: () => undefined }, config: { get: () => [] } }
  const run = (state: unknown) =>
    isEditor(
      // The policy reads only `state` and, for the log, `request`.
      { state, request: { ip: '203.0.113.9' } } as unknown as Parameters<typeof isEditor>[0],
      {},
      { strapi: host as unknown as Core.Strapi }
    )

  it('lets an editor through', () => {
    const state = {
      auth: { strategy: { name: 'users-permissions' } },
      user: { role: { type: 'editor' } },
    }

    expect(run(state)).toBe(true)
  })

  it('refuses a reader of another role', () => {
    const state = {
      auth: { strategy: { name: 'users-permissions' } },
      user: { role: { type: 'authenticated' } },
    }

    expect(run(state)).toBe(false)
  })

  it('refuses a request whose state is not an object', () => {
    expect(run(null)).toBe(false)
    expect(run(undefined)).toBe(false)
  })
})
