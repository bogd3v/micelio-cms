import type { Core } from '@strapi/strapi'
import { fieldOf } from './stored-value'

const ROLE_UID = 'plugin::users-permissions.role'
const PERMISSION_UID = 'plugin::users-permissions.permission'
const EDITOR = {
  name: 'Editor',
  type: 'editor',
  description: 'Puede ver borradores en el sitio',
}
// Read-only: editors review drafts on the site with `?status=draft`; creating,
// editing and publishing stays in the admin panel. Tags are included because
// the frontend populates them on every article and Strapi rejects the whole
// request when the role can't read a populated type. `user.me` lets the
// frontend read the session user and its role. `drafts` is the pending
// drafts list (GET /api/articles/drafts).
const ACTIONS = [
  'api::article.article.find',
  'api::article.article.findOne',
  'api::article.article.drafts',
  'plugin::micelio.category.find',
  'plugin::micelio.category.findOne',
  'api::author.author.find',
  'api::author.author.findOne',
  'plugin::micelio.tag.find',
  'plugin::micelio.tag.findOne',
  'plugin::upload.content-api.find',
  'plugin::upload.content-api.findOne',
  'plugin::users-permissions.user.me',
]

/** Whether the role was created in this run and how many permissions were added. */
export type EditorRoleReport = { roleCreated: boolean; permissionsGranted: number }

/**
 * Creates the users-permissions Editor role (issue #53) and grants it read
 * access to what the draft view needs. Idempotent: an existing role (matched by
 * `type`) is reused as is, and only missing permissions are created; nothing
 * the admin added by hand is removed.
 */
export async function ensureEditorRole(strapi: Core.Strapi): Promise<EditorRoleReport> {
  let role: unknown = await strapi.db.query(ROLE_UID).findOne({ where: { type: EDITOR.type } })
  const roleCreated = !role
  if (!role) {
    role = await strapi.db.query(ROLE_UID).create({ data: EDITOR })
  }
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
  return { roleCreated, permissionsGranted: missing.length }
}
