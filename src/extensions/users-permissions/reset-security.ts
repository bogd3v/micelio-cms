// Reset-code expiry and JWT revocation after a password change (advisory
// GHSA-xfrm-8c63-m3cj, ASVS V6.4.3). Both rely on two private columns this
// extension adds to the users-permissions user, so no plugin file is patched.
import type { Context } from 'koa'
import { errors } from '@strapi/utils'
import { callMethod, isRecord, memberOf } from '../../utils/shape'
import { hashUserToken } from '../../utils/user-token'
import type { ServiceFactory } from './types'
import { wrapMethod } from './wrap-method'

const USER_UID = 'plugin::users-permissions.user'
const USER_SERVICE = 'the users-permissions user service'
const JWT_SERVICE = 'the users-permissions jwt service'

/** How long a password reset code works after `forgotPassword` issued it. */
const RESET_CODE_TTL_MS = 60 * 60 * 1000

/** Attributes added to the user: when the reset code was issued, and when the password last changed. */
export const SECURITY_ATTRIBUTES = {
  resetPasswordIssuedAt: { type: 'datetime', private: true, configurable: false },
  passwordChangedAt: { type: 'datetime', private: true, configurable: false },
} as const

type Params = Record<string, unknown>

/**
 * Adds the timestamps that go with a write: a new reset code stamps its issue
 * time, clearing it clears the stamp, and a new password stamps the change.
 * Every plugin path (`forgotPassword`, `resetPassword`, `changePassword`,
 * admin edits) goes through `user.edit`, so this is the one place to do it.
 */
function withSecurityStamps(params: Params, now: Date = new Date()): Params {
  const stamped: Params = { ...params }
  if ('resetPasswordToken' in params) {
    stamped.resetPasswordIssuedAt = params.resetPasswordToken ? now.toISOString() : null
  }
  if (typeof params.password === 'string' && params.password !== '') {
    stamped.passwordChangedAt = now.toISOString()
  }
  return stamped
}

/** Whether a reset code issued at `issuedAt` still works. A code with no stamp (issued before this fix) does not. */
function isResetCodeFresh(issuedAt: unknown, now: number = Date.now()): boolean {
  if (typeof issuedAt !== 'string') return false
  const issued = Date.parse(issuedAt)
  return Number.isFinite(issued) && now - issued <= RESET_CODE_TTL_MS
}

/**
 * Whether a JWT was issued before the password last changed. `iat` has
 * second precision, so the token the reset itself returns (same second) stays valid.
 */
function isIssuedBeforePasswordChange(iat: unknown, changedAt: unknown): boolean {
  if (typeof iat !== 'number' || typeof changedAt !== 'string') return false
  const changed = Date.parse(changedAt)
  return Number.isFinite(changed) && iat < Math.floor(changed / 1000)
}

/**
 * Stores a new confirmation token or reset code as its SHA-256. The plugin
 * emails the value from a local variable and only passes it to `user.edit`,
 * so the link keeps the plain token while the database holds the hash.
 * Clearing (`null`) passes through.
 */
function withHashedTokens(params: Params): Params {
  const hashed: Params = { ...params }
  for (const key of ['confirmationToken', 'resetPasswordToken']) {
    const value = params[key]
    if (typeof value === 'string' && value !== '') hashed[key] = hashUserToken(value)
  }
  return hashed
}

/** Wraps `user.edit` so every write carries the stamps of `withSecurityStamps` and stores tokens hashed. */
export function wrapUserService(factory: ServiceFactory): ServiceFactory {
  return (args) => {
    const service = factory(args)
    wrapMethod(
      service,
      'edit',
      USER_SERVICE,
      (edit) => (id, params) =>
        edit(id, withHashedTokens(withSecurityStamps(isRecord(params) ? params : {})))
    )
    return service
  }
}

/** Wraps `jwt.verify` so a legacy token older than the last password change is rejected. */
export function wrapJwtService(factory: ServiceFactory): ServiceFactory {
  return (args) => {
    const service = factory(args)
    wrapMethod(service, 'verify', JWT_SERVICE, (verify) => async (token) => {
      const payload = await verify(token)
      // `refresh` mode revokes through its sessions and carries no `iat` here.
      if (!isRecord(payload) || payload.id === undefined || payload.iat === undefined) {
        return payload
      }
      const user: unknown = await strapi.db
        .query(USER_UID)
        .findOne({ select: ['passwordChangedAt'], where: { id: payload.id } })
      const changedAt = isRecord(user) ? user.passwordChangedAt : undefined
      if (isIssuedBeforePasswordChange(payload.iat, changedAt)) {
        throw new Error('Invalid token.')
      }
      return payload
    })
    return service
  }
}

/**
 * Wraps `resetPassword` to refuse a code older than `RESET_CODE_TTL_MS`, and
 * burns it so it can't be tried again.
 *
 * @throws `ValidationError` with the plugin's own message for an unknown code,
 * so an expired code is indistinguishable from a wrong one.
 */
export function wrapResetPassword(
  resetPassword: (ctx: Context) => Promise<unknown>
): (ctx: Context) => Promise<unknown> {
  return async (ctx) => {
    const body: unknown = ctx.request.body
    const code = isRecord(body) ? body.code : undefined
    if (isRecord(body) && typeof code === 'string' && code !== '') {
      // The database holds the hash; the plugin's own lookup below gets it too.
      const hashed = hashUserToken(code)
      body.code = hashed
      const user: unknown = await strapi.db.query(USER_UID).findOne({
        select: ['id', 'resetPasswordIssuedAt'],
        where: { resetPasswordToken: hashed },
      })
      if (user && !isResetCodeFresh(memberOf(user, 'resetPasswordIssuedAt', USER_UID))) {
        await callMethod(
          strapi.plugin('users-permissions').service('user'),
          'edit',
          USER_SERVICE,
          memberOf(user, 'id', USER_UID),
          { resetPasswordToken: null }
        )
        throw new errors.ValidationError('Incorrect code provided')
      }
    }
    return resetPassword(ctx)
  }
}
