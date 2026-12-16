import { describe, it, expect } from '@jest/globals'
import type { Service } from '../src/extensions/users-permissions/types'
import { callMethod } from '../src/utils/shape'
import { wrapMethod } from '../src/extensions/users-permissions/wrap-method'

// The users-permissions extension replaces methods of the plugin's services:
// the plugin's own method stays reachable, with `this` kept, and a service
// without the method is refused at the boot, not at its first call.

describe('wrapMethod', () => {
  it('hands the plugin its own method, bound to the service', () => {
    const service: Service = {
      tag: 'plugin',
      edit(this: { tag: string }, id: unknown) {
        return `${this.tag}:${String(id)}`
      },
    }

    wrapMethod(service, 'edit', 'the user service', (edit) => (id) => `wrapped ${String(edit(id))}`)

    expect(callMethod(service, 'edit', 'the user service', 7)).toBe('wrapped plugin:7')
  })

  it('refuses a service that has no such method', () => {
    const service: Service = { issue: () => 'token' }

    expect(() => wrapMethod(service, 'verify', 'the jwt service', (verify) => verify)).toThrow(
      new TypeError('unexpected shape of the jwt service')
    )
  })
})
