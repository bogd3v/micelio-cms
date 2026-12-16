/**
 * site-setting service: reads the default site in the shape of the retired single type.
 */

import { factories } from '@strapi/strapi'
import type { Modules } from '@strapi/types'
import { SITE_UID } from '@micelio/strapi-plugin-core/strapi-server'
import { SITE_SETTING_UID } from '../../../constants/uids'

/** What a site has and the single type never had: not part of the 0.6 answer. */
const SITE_ONLY_ATTRIBUTES = ['slug', 'hosts', 'isDefault', 'editorialPolicy', 'localizations']

/** What the caller reads the settings with: its `filters`, `fields`, `populate` and `locale`. */
type Params = Modules.Documents.ServiceParams<typeof SITE_UID>['findFirst']

export default factories.createCoreService(SITE_SETTING_UID, ({ strapi }) => ({
  /**
   * The default site, read with the caller's `fields`, `populate` and `locale`, without the
   * attributes only a site has; `null` when no site is the default or it has no row in the locale.
   */
  async find(params: Params = {}) {
    const own = { isDefault: true }
    const site = await strapi.documents(SITE_UID).findFirst({
      ...params,
      filters: params.filters ? { $and: [params.filters, own] } : own,
    })
    if (!site) return null
    for (const name of SITE_ONLY_ATTRIBUTES) Reflect.deleteProperty(site, name)
    return site
  },
}))
