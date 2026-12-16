import { describe, it, expect, jest, afterEach } from '@jest/globals'
import type { Context } from 'koa'
import extend from '../src/extensions/users-permissions/strapi-server'

// DELETE /users/me acts on the user of the JWT only. A request whose state holds
// no user with an id, such as the Public role's, gets 401 before a password is read.

type Plugin = Parameters<typeof extend>[0]

describe('DELETE /users/me handler', () => {
  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'strapi')
  })

  const handlerFor = () => {
    // The wrappers of the extension read the global `strapi`; nobody is signed in here, so they log nothing.
    Reflect.set(globalThis, 'strapi', {})
    const plugin: Plugin = {
      controllers: {
        user: { me: async () => undefined, destroyMe: async () => undefined },
        auth: () => ({
          callback: async () => undefined,
          register: async () => undefined,
          forgotPassword: async () => undefined,
          resetPassword: async () => undefined,
          changePassword: async () => undefined,
          emailConfirmation: async () => undefined,
        }),
      },
      services: { user: () => ({}), jwt: () => ({}) },
      contentTypes: { user: { schema: { attributes: {} } } },
      routes: { 'content-api': { routes: [] } },
    }
    return extend(plugin).controllers.user.destroyMe
  }

  it.each([[undefined], [{}], [{ id: 'one' }]])(
    'answers 401 for the state user %j',
    async (user) => {
      const unauthorized = jest.fn()
      const ctx = { state: { user }, request: { body: { password: 'x' } }, unauthorized }
      const handler = handlerFor()

      await handler?.(ctx as unknown as Context)

      expect(unauthorized).toHaveBeenCalledTimes(1)
    }
  )
})
