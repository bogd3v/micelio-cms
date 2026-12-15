import type { Core } from '@strapi/strapi'
import { callMethod } from '../utils/shape'
import { fieldOf } from './stored-value'

const PERMISSION_UID = 'plugin::users-permissions.permission'
const PERMISSIONS_SERVICE = 'plugin::users-permissions.users-permissions'
const SUBSCRIBER_ACTION_PREFIX = 'api::subscriber.subscriber.'

/**
 * Removes every users-permissions permission on subscribers. The frontend
 * server is the only client: it reads and writes them with its API token, so
 * no role needs them, and a public `create` would let anyone store a
 * subscriber already confirmed or with tokens of their choosing. Idempotent.
 * Returns how many permissions were removed.
 */
export async function revokeSubscriberPermissions(strapi: Core.Strapi): Promise<number> {
  const permissions: unknown[] = await strapi.db.query(PERMISSION_UID).findMany({
    select: ['id'],
    where: { action: { $startsWith: SUBSCRIBER_ACTION_PREFIX } },
  })
  if (permissions.length === 0) return 0

  await strapi.db.query(PERMISSION_UID).deleteMany({
    where: {
      id: { $in: permissions.map((permission) => fieldOf(permission, 'id', PERMISSION_UID)) },
    },
  })
  await callMethod(strapi.service(PERMISSIONS_SERVICE), 'initialize', PERMISSIONS_SERVICE)
  return permissions.length
}
