import type { Core } from '@strapi/strapi'
import { withPageSettings } from '@micelio/strapi-plugin-core/strapi-server'
import { callMethod, isRecord, listOf, memberOf, stringOf } from '../utils/shape'

const ROLE_UID = 'admin::role'
const PERMISSION_UID = 'admin::permission'
const PAGE_UID = 'api::page.page'
const ACTION_PREFIX = 'plugin::content-manager.explorer.'
/** Strapi's own names for the roles it creates beside Super Admin. */
const ROLE_NAMES = ['Editor', 'Author']

/** Strapi's service that lists a type's fields in a role. */
const CONTENT_TYPE_SERVICE = 'admin::content-type'

/** The attributes `withPageSettings` adds to a schema, whatever the core's version adds. */
function pageSettingsAttributes(): Set<string> {
  const empty = { kind: 'collectionType', info: {}, options: {}, attributes: {} }
  const { attributes } = withPageSettings(empty as Parameters<typeof withPageSettings>[0])
  return new Set(Object.keys(attributes))
}

/** The top-level attribute of a field path: `visibility` for `visibility.inMenu`. */
function attributeOf(field: string): string {
  return String(field.split('.')[0])
}

/**
 * Lets the admin roles Editor and Author save the page settings of `withPageSettings` on an
 * instance that upgrades (#517, follow-up of #414).
 *
 * @remarks
 * Strapi lists in a role the fields that exist when it creates the role, so on an instance whose
 * roles predate the page settings the Content Manager drops the `pageType` and `visibility` those
 * roles send. For each role, matched by name, this adds the page-settings fields to its permissions
 * on pages whose action is one of the Content Manager's and that list fields.
 *
 * The fields are the ones Strapi lists in a role it creates: its `getNestedFields` over the page's
 * schema (so `visibility` is its leaves, `visibility.inMenu`, `visibility.inSitemap` and
 * `visibility.noindex`), kept to the attributes `withPageSettings` adds. Strapi leaves out every
 * attribute that is not visible, so the template record (`templateId`, `templateVersion`) and the
 * private `templateSamples` and `templateFixed` are not granted, as a fresh role does not list them.
 *
 * Idempotent, and it never overrides an admin's choice: a permission that already lists any
 * page-settings field (one an admin narrowed on purpose included), one with an empty `fields` list
 * and one with no `fields` list are left as they are. Only field lists change: no action, condition,
 * role or subject is added. Does nothing when the roles do not exist.
 *
 * @returns How many permissions were changed.
 */
export async function grantEditorsPageSettings(strapi: Core.Strapi): Promise<number> {
  const roles: unknown[] = await strapi.db.query(ROLE_UID).findMany({
    select: ['id'],
    where: { name: { $in: ROLE_NAMES } },
  })
  if (roles.length === 0) return 0

  const settings = pageSettingsAttributes()
  const nested = callMethod(
    strapi.service(CONTENT_TYPE_SERVICE),
    'getNestedFields',
    CONTENT_TYPE_SERVICE,
    strapi.contentType(PAGE_UID),
    { components: strapi.components }
  )
  const fields = listOf(nested, CONTENT_TYPE_SERVICE)
    .map((field) => stringOf(field, CONTENT_TYPE_SERVICE))
    .filter((field) => settings.has(attributeOf(field)))
  if (fields.length === 0) return 0
  const granted = new Set(fields.map(attributeOf))

  const permissions = strapi.db.query(PERMISSION_UID)
  let changed = 0
  for (const role of roles) {
    const pagePermissions: unknown[] = await permissions.findMany({
      where: {
        role: memberOf(role, 'id', ROLE_UID),
        subject: PAGE_UID,
        action: { $startsWith: ACTION_PREFIX },
      },
    })
    for (const permission of pagePermissions) {
      const properties = memberOf(permission, 'properties', PERMISSION_UID)
      if (!isRecord(properties) || !Array.isArray(properties.fields)) continue
      const listed: unknown[] = properties.fields
      if (listed.length === 0) continue
      if (listed.some((field) => granted.has(attributeOf(stringOf(field, PERMISSION_UID)))))
        continue
      await permissions.update({
        where: { id: memberOf(permission, 'id', PERMISSION_UID) },
        data: { properties: { ...properties, fields: [...listed, ...fields] } },
      })
      changed += 1
    }
  }
  return changed
}
