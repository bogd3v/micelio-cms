import type { Core } from '@strapi/strapi'
import { SITE_UID } from '@micelio/strapi-plugin-core/strapi-server'
import { componentAttributes } from '../utils/components'
import { isRecord, memberOf, stringOf } from '../utils/shape'

const PERMISSION_UID = 'admin::permission'
const SUPER_ADMIN_CODE = 'strapi-super-admin'
const WRITE_ACTIONS = [
  'plugin::content-manager.explorer.create',
  'plugin::content-manager.explorer.update',
]
const THEME_FIELD = 'theme'

const isThemePath = (path: string): boolean =>
  path === THEME_FIELD || path.startsWith(`${THEME_FIELD}.`)

/** The leaf field paths of the site other than the theme, as Strapi lists them in a role. */
function fieldsWithoutTheme(strapi: Core.Strapi): string[] {
  type Attributes = Record<string, { type: string; component?: string }>
  const walk = (attributes: Attributes, prefix: string, depth: number): string[] =>
    Object.entries(attributes).flatMap(([name, attribute]) => {
      const path = prefix ? `${prefix}.${name}` : name
      if (attribute.type !== 'component' || !attribute.component || depth === 0) return [path]
      const nested = componentAttributes(strapi, attribute.component)
      const inner = walk(nested, path, depth - 1)
      return inner.length > 0 ? inner : [path]
    })
  const attributes = strapi.contentType(SITE_UID).attributes as Attributes
  return walk(attributes, '', 15).filter((path) => !isThemePath(path))
}

/**
 * Takes the theme out of what every admin role but Super Admin may write on the site
 * (#97, micelio ADR 0009, "Who may change the theme"; the site is `plugin::micelio.site`, which
 * replaced the single type `api::site-setting` in 0.7).
 *
 * @remarks
 * Changing the theme decides what the server downloads and installs, so it is a privileged
 * permission. Strapi can restrict a field of a content type per role, so the roles keep editing
 * the rest of the site: for `create` and `update` on `plugin::micelio.site`, the
 * paths `theme` and `theme.*` are removed from the permission's `fields`. A permission with no
 * list of fields (every field) gets the explicit list of the others. Super Admin is untouched.
 * The permissions of an admin API token have no role and are narrowed the same way; the content API
 * tokens have `find` only (`src/migrations/api-tokens.ts`). `restrictThemeWrites` enforces it on every write.
 * Idempotent: runs on every boot, so a role an admin created and gave the theme loses it again.
 *
 * @returns How many permissions were changed.
 */
export async function restrictThemeToSuperAdmin(strapi: Core.Strapi): Promise<number> {
  const permissions = strapi.db.query(PERMISSION_UID)
  const rows: unknown[] = await permissions.findMany({
    where: {
      subject: SITE_UID,
      action: { $in: WRITE_ACTIONS },
    },
    populate: ['role'],
  })

  let changed = 0
  for (const row of rows) {
    // A permission of an admin API token has no role; only a Super Admin role is left alone.
    const role = memberOf(row, 'role', PERMISSION_UID)
    if (isRecord(role) && role.code === SUPER_ADMIN_CODE) continue
    const stored = memberOf(row, 'properties', PERMISSION_UID)
    const properties = isRecord(stored) ? stored : {}
    const listed: unknown = properties.fields
    const kept = Array.isArray(listed)
      ? listed.filter((path) => !isThemePath(stringOf(path, PERMISSION_UID)))
      : fieldsWithoutTheme(strapi)
    if (Array.isArray(listed) && kept.length === listed.length) continue
    await permissions.update({
      where: { id: memberOf(row, 'id', PERMISSION_UID) },
      data: { properties: { ...properties, fields: kept } },
    })
    changed += 1
  }
  return changed
}
