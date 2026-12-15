// Adds DELETE /api/users/me so each person can delete their own account
// (issue #52). Strapi has no such route, and opening `DELETE /api/users/:id`
// to a role would let it delete anyone.
import type { Context, Next } from 'koa'
import { errors } from '@strapi/utils'
import { userIdFromState } from '../../utils/auth-events'
import { callMethod, isRecord, memberOf } from '../../utils/shape'
import {
  wrapChangePasswordEvents,
  wrapDestroyMeEvents,
  wrapEmailConfirmationEvents,
  wrapForgotPasswordEvents,
  wrapLoginEvents,
  wrapRegisterEvents,
  wrapResetPasswordEvents,
} from './auth-events'
import { checkPassword, deleteAccount } from './delete-account'
import { handleEmailConfirmation, onlyConfirmation } from './email-confirmation'
import { wrapJwtClaims } from './jwt-claims'
import {
  SECURITY_ATTRIBUTES,
  wrapJwtService,
  wrapResetPassword,
  wrapUserService,
} from './reset-security'
import type { ServiceFactory } from './types'

const ME = 'the answer of /users/me'

type Route = { method: string; path: string; handler: string; config?: Record<string, unknown> }

type Handler = (ctx: Context) => Promise<unknown>

/** The actions of the plugin's `auth` controller that this extension wraps or replaces. */
type AuthAction =
  | 'callback'
  | 'register'
  | 'forgotPassword'
  | 'resetPassword'
  | 'changePassword'
  | 'emailConfirmation'

/** The plugin exports `auth` as a factory, so a property assigned on it would be ignored. */
type AuthControllerFactory = (args: { strapi: unknown }) => Record<AuthAction, Handler>

interface UsersPermissionsPlugin {
  controllers: {
    user: Record<string, Handler> & Record<'me', Handler>
    auth: AuthControllerFactory
  }
  services: Record<string, ServiceFactory> & Record<'user' | 'jwt', ServiceFactory>
  contentTypes: { user: { schema: { attributes: Record<string, unknown> } } }
  routes: { 'content-api': { routes: Route[] } }
}

/**
 * Keeps only `password` in the body before the plugin's rate limiter, which
 * keys the bucket on `body.email` when present: an extra `email` per request
 * would get a fresh bucket each time and bypass the limit.
 */
async function onlyPassword(ctx: Context, next: Next) {
  const body: unknown = ctx.request.body
  ctx.request.body = { password: isRecord(body) ? body.password : undefined }
  await next()
}

export default (plugin: UsersPermissionsPlugin): UsersPermissionsPlugin => {
  // Reset codes expire and a password change revokes older JWTs (GHSA-xfrm-8c63-m3cj).
  Object.assign(plugin.contentTypes.user.schema.attributes, SECURITY_ATTRIBUTES)
  plugin.services.user = wrapUserService(plugin.services.user)
  plugin.services.jwt = wrapJwtService(wrapJwtClaims(plugin.services.jwt))
  const authFactory = plugin.controllers.auth
  plugin.controllers.auth = (args) => {
    const auth = authFactory(args)
    // The event wrappers are outermost, so they see the final outcome (ASVS V16.3.1).
    auth.resetPassword = wrapResetPasswordEvents(strapi, wrapResetPassword(auth.resetPassword))
    auth.emailConfirmation = wrapEmailConfirmationEvents(strapi, handleEmailConfirmation)
    auth.callback = wrapLoginEvents(strapi, auth.callback)
    auth.register = wrapRegisterEvents(strapi, auth.register)
    auth.forgotPassword = wrapForgotPasswordEvents(strapi, auth.forgotPassword)
    auth.changePassword = wrapChangePasswordEvents(strapi, auth.changePassword)
    return auth
  }

  // The frontend reads the role of the session user (`role.type === 'editor'`)
  // from /users/me, but populating `role` needs `role.find` on the caller's
  // role, which would list every role to anyone signed in. The authenticated
  // user's own role is already loaded, so add it when the response lacks it.
  const me = plugin.controllers.user.me
  plugin.controllers.user.me = async (ctx: Context) => {
    await me(ctx)
    const user: unknown = ctx.state.user
    const role: unknown = isRecord(user) ? user.role : undefined
    const body: unknown = ctx.body
    if (
      isRecord(role) &&
      typeof body === 'object' &&
      body !== null &&
      !memberOf(body, 'role', ME)
    ) {
      const { id, documentId, name, type } = role
      ctx.body = { ...body, role: { id, documentId, name, type } }
    }
  }

  plugin.controllers.user.destroyMe = wrapDestroyMeEvents(strapi, async (ctx: Context) => {
    // Only the user of the JWT, never an id from the request. The Public role
    // has this action only so a request without a JWT gets here and answers
    // 401, as /users/me does, instead of Strapi's 403.
    const userId = userIdFromState(ctx.state.user)
    if (userId === undefined) return callMethod(ctx, 'unauthorized', 'the Koa context')

    const password = memberOf(ctx.request.body, 'password', 'the request body')
    if (!(await checkPassword(strapi, userId, password))) {
      throw new errors.ValidationError('Invalid password')
    }

    await deleteAccount(strapi, userId)
    ctx.status = 204
    return undefined
  })

  // First, so `/users/:id` doesn't take `me` as an id.
  plugin.routes['content-api'].routes.unshift({
    method: 'DELETE',
    path: '/users/me',
    handler: 'user.destroyMe',
    config: {
      prefix: '',
      middlewares: [onlyPassword, 'plugin::users-permissions.rateLimit'],
    },
  })

  // POST confirms without a GET (ASVS V3.5.3). Same action as the GET, so the
  // Public role's permission already covers it.
  plugin.routes['content-api'].routes.push({
    method: 'POST',
    path: '/auth/email-confirmation',
    handler: 'auth.emailConfirmation',
    config: {
      prefix: '',
      middlewares: [onlyConfirmation, 'plugin::users-permissions.rateLimit'],
    },
  })

  return plugin
}
