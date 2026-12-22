/**
 * site-setting service: reads the default site in the shape of the retired single type.
 */

import { factories } from '@strapi/strapi'
import type { Modules } from '@strapi/types'
import { SITE_UID } from '@micelio/strapi-plugin-core/strapi-server'
import { SITE_SETTING_UID } from '../../../constants/uids'
import { isRecord, optionalMember } from '../../../utils/shape'

/** What a site has and the single type never had: not part of the 0.6 answer. */
const SITE_ONLY_ATTRIBUTES = ['slug', 'hosts', 'isDefault', 'editorialPolicy', 'localizations']

/** What the answer has of each theme of the site's list: its exact pin, not the id of its row. */
const PIN_ATTRIBUTES = ['themeId', 'themeVersion', 'themeDigest']

/** What the caller reads the settings with: its `filters`, `fields`, `populate` and `locale`. */
type Params = Modules.Documents.ServiceParams<typeof SITE_UID>['findFirst']

/**
 * The caller's parameters, which also ask for the site's list of installed themes when they ask for
 * the components of `theme`. Strapi has already replaced `*` with the components the single type's
 * `site.theme` has, which is `accentOverrides` alone.
 */
function withInstalledThemes(params: Params): Params {
  const { populate } = params
  if (!isRecord(populate) || !isRecord(populate.theme)) return params
  const nested = populate.theme.populate
  if (!isRecord(nested) || !('accentOverrides' in nested)) return params
  const theme = { ...populate.theme, populate: { ...nested, installed: true } }
  return { ...params, populate: { ...populate, theme } }
}

/** Leaves in each installed theme of the site only its pin. */
function keepPins(site: object): void {
  const theme = optionalMember(site, 'theme')
  if (!isRecord(theme) || !Array.isArray(theme.installed)) return
  theme.installed = theme.installed.map((entry: unknown) =>
    Object.fromEntries(PIN_ATTRIBUTES.map((name) => [name, optionalMember(entry, name)]))
  )
}

export default factories.createCoreService(SITE_SETTING_UID, ({ strapi }) => ({
  /**
   * The default site, read with the caller's `fields`, `populate` and `locale`, without the
   * attributes only a site has; `null` when no site is the default or it has no row in the locale.
   *
   * When the caller populates `theme` with `*`, the theme also has `installed`, the site's list of
   * installed themes in its order, each with its pin only: the component of the single type has no
   * such field, so the sanitized query cannot name it.
   */
  async find(params: Params = {}) {
    const own = { isDefault: true }
    const site = await strapi.documents(SITE_UID).findFirst({
      ...withInstalledThemes(params),
      filters: params.filters ? { $and: [params.filters, own] } : own,
    })
    if (!site) return null
    for (const name of SITE_ONLY_ATTRIBUTES) Reflect.deleteProperty(site, name)
    keepPins(site)
    return site
  },
}))
