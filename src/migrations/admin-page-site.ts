import type { Core } from '@strapi/strapi'
import { SITE_UID } from '@micelio/strapi-plugin-core/strapi-server'
import { localeCodes } from '../utils/i18n-locales'
import { callMethod, isRecord, listOf, memberOf } from '../utils/shape'

const ROLE_UID = 'admin::role'
const PERMISSION_UID = 'admin::permission'
const PAGE_UID = 'api::page.page'
const ACTION_PREFIX = 'plugin::content-manager.explorer.'
const READ_ACTION = `${ACTION_PREFIX}read`
/** Strapi's own names for the roles it creates beside Super Admin. */
const ROLE_NAMES = ['Editor', 'Author']
/** Attribute types that hold another entry or a file, not a value to show in a picker. */
const NESTED_TYPES = new Set(['relation', 'component', 'dynamiczone', 'media'])
/** Strapi gives Author this condition on every type; no site has a creator, so it hides them all. */
const CREATOR_CONDITION = 'admin::is-creator'

/** Strapi's service that writes a role's permissions. */
const ROLE_SERVICE = 'admin::role'

/**
 * Lets the admin roles Editor and Author pick the site of the pages they create (#373, decision
 * D9 of #360).
 *
 * @remarks
 * Strapi lists in a role the content types and fields that exist when it creates the role, so on an
 * instance that upgrades the Content Manager gives Editor and Author no site to choose and drops
 * the `site` of the page they send ("site is required"). For each role, matched by name, this:
 *
 * - gives it `plugin::content-manager.explorer.read` on `plugin::micelio.site`, on the scalar
 *   fields of the site and on every locale (the site is localised, and a permission with no
 *   `locales` lists no entry of a localised type), and mends one that has no `locales` or that
 *   Strapi gave Author with the condition `admin::is-creator`, which no site satisfies;
 * - adds `site` to the fields of its permissions on pages that list fields.
 *
 * Only reading sites is granted, and "Preview drafts on the frontend" stays with the Super Admin.
 * Idempotent: a permission that already has what it needs is left as it is, including one whose
 * `locales` an admin emptied on purpose. Does nothing when the roles do not exist. A locale added
 * later is the admin's to give, as Strapi does for every role but Super Admin.
 *
 * @returns How many permissions were created or changed.
 */
export async function grantEditorsPageSite(strapi: Core.Strapi): Promise<number> {
  const roles: unknown[] = await strapi.db.query(ROLE_UID).findMany({
    select: ['id'],
    where: { name: { $in: ROLE_NAMES } },
  })
  if (roles.length === 0) return 0

  const attributes = strapi.contentType(SITE_UID).attributes as Record<string, { type: string }>
  const fields = Object.entries(attributes)
    .filter(([, attribute]) => !NESTED_TYPES.has(attribute.type))
    .map(([name]) => name)
  const locales = await localeCodes(strapi)

  const permissions = strapi.db.query(PERMISSION_UID)
  let changed = 0
  for (const role of roles) {
    const roleId = memberOf(role, 'id', ROLE_UID)
    const reads: unknown[] = await permissions.findMany({
      where: { role: roleId, action: READ_ACTION, subject: SITE_UID },
    })
    if (reads.length === 0) {
      await callMethod(strapi.service(ROLE_SERVICE), 'addPermissions', ROLE_SERVICE, roleId, [
        {
          action: READ_ACTION,
          subject: SITE_UID,
          properties: { fields, locales },
          conditions: [],
        },
      ])
      changed += 1
    }
    for (const read of reads) {
      const conditions = memberOf(read, 'conditions', PERMISSION_UID) ?? []
      const isCreatorOnly = Array.isArray(conditions) && conditions.includes(CREATOR_CONDITION)
      const stored = memberOf(read, 'properties', PERMISSION_UID)
      const properties = isRecord(stored) ? stored : {}
      // Both arrive: `null` stored in the JSON column, `undefined` for a property not there.
      const hasLocales = properties.locales !== null && properties.locales !== undefined
      if (hasLocales && !isCreatorOnly) continue
      await permissions.update({
        where: { id: memberOf(read, 'id', PERMISSION_UID) },
        data: {
          properties: { ...properties, locales: properties.locales ?? locales },
          conditions: listOf(conditions, PERMISSION_UID).filter(
            (name) => name !== CREATOR_CONDITION
          ),
        },
      })
      changed += 1
    }

    const pagePermissions: unknown[] = await permissions.findMany({
      where: { role: roleId, subject: PAGE_UID, action: { $startsWith: ACTION_PREFIX } },
    })
    for (const permission of pagePermissions) {
      const properties = memberOf(permission, 'properties', PERMISSION_UID)
      if (!isRecord(properties) || !Array.isArray(properties.fields)) continue
      const listed: unknown[] = properties.fields
      if (listed.includes('site')) continue
      await permissions.update({
        where: { id: memberOf(permission, 'id', PERMISSION_UID) },
        data: { properties: { ...properties, fields: [...listed, 'site'] } },
      })
      changed += 1
    }
  }
  return changed
}
