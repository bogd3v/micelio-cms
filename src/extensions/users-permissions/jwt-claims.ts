// Type and audience claims on reader JWTs (ASVS V9.2.2, V9.2.3). The plugin
// signs `{ id }` only, so a token signed with the same secret for another
// purpose would pass. Both claims are added on issue and required on verify.
import { READER_JWT_AUDIENCE, READER_JWT_TYPE } from '../../constants/jwt'
import { isRecord } from '../../utils/shape'
import type { ServiceFactory } from './types'
import { wrapMethod } from './wrap-method'

const JWT_SERVICE = 'the users-permissions jwt service'

/**
 * Wraps the users-permissions `jwt` service so `issue` adds the reader `type`
 * and `aud`, and `verify` refuses a token without them.
 *
 * @remarks
 * Tokens issued before this change have neither claim and stop working: the
 * reader signs in again. In `refresh` mode the plugin mints and checks its own
 * session tokens, so `verify` leaves them alone.
 *
 * @throws `Error` `Invalid token.` from `verify`, the plugin's own message, so the strategy answers 401.
 */
export function wrapJwtClaims(factory: ServiceFactory): ServiceFactory {
  return (args) => {
    const service = factory(args)
    wrapMethod(
      service,
      'issue',
      JWT_SERVICE,
      (issue) => (payload, options) =>
        issue({ ...(isRecord(payload) ? payload : {}), type: READER_JWT_TYPE }, options)
    )
    wrapMethod(service, 'verify', JWT_SERVICE, (verify) => async (token) => {
      const payload = await verify(token)
      const mode: string = strapi.config.get(
        'plugin::users-permissions.jwtManagement',
        'legacy-support'
      )
      if (mode === 'refresh') return payload
      const claims = isRecord(payload) ? payload : {}
      if (claims.type !== READER_JWT_TYPE || claims.aud !== READER_JWT_AUDIENCE) {
        throw new Error('Invalid token.')
      }
      return payload
    })
    return service
  }
}
