import type { Core } from '@strapi/strapi'
import { fieldOf } from './stored-value'

const ROLE_UID = 'plugin::users-permissions.role'
const PERMISSION_UID = 'plugin::users-permissions.permission'
const ACTIONS = ['plugin::micelio.tag.find', 'plugin::micelio.tag.findOne']

/**
 * Lets the public role read tags, as it reads categories. The frontend asks
 * for `populate[tags]` on every article list, and Strapi rejects the whole
 * request when the role can't read the populated type, so this can't wait for
 * someone to tick the boxes in the admin. Idempotent: only missing actions are
 * created. Returns how many were created.
 */
export async function grantPublicTagPermissions(strapi: Core.Strapi): Promise<number> {
  const role: unknown = await strapi.db.query(ROLE_UID).findOne({ where: { type: 'public' } })
  if (!role) return 0
  const roleId = fieldOf(role, 'id', ROLE_UID)

  const existing: unknown[] = await strapi.db.query(PERMISSION_UID).findMany({
    select: ['action'],
    where: { role: roleId, action: { $in: ACTIONS } },
  })
  const granted = new Set(
    existing.map((permission) => fieldOf(permission, 'action', PERMISSION_UID))
  )
  const missing = ACTIONS.filter((action) => !granted.has(action))

  for (const action of missing) {
    await strapi.db.query(PERMISSION_UID).create({ data: { action, role: roleId } })
  }
  return missing.length
}
