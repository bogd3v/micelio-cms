/**
 * site-setting controller: answers `GET /api/site-setting` from the default site.
 */

import { factories } from '@strapi/strapi'
import type { Context } from 'koa'
import { SITE_SETTING_UID } from '../../../constants/uids'
import { callMethod } from '../../../utils/shape'

/** The controller, whose typing leaves optional the helpers `createCoreController` gives it. */
const CONTROLLER = 'the site-setting controller'

const CONTEXT = 'the request context'

export default factories.createCoreController(SITE_SETTING_UID, ({ strapi }) => ({
  /**
   * The settings of the default site in the shape the single type answered in 0.6: the same
   * fields, the same `populate`, `fields` and `locale`, and the same sanitizing of relations and
   * private fields. The attributes a site adds (`slug`, `hosts`, `isDefault`, `editorialPolicy`) are
   * left out, so the content API the frontend reads does not change (standard, section 6). One field
   * is new since 0.6: `theme.installed`, which the service adds.
   */
  async find(ctx: Context) {
    await callMethod(this, 'validateQuery', CONTROLLER, ctx)
    const query = await callMethod(this, 'sanitizeQuery', CONTROLLER, ctx)
    const service = strapi.service(SITE_SETTING_UID)
    const entity = await callMethod(service, 'find', 'the site-setting service', query)
    if (!entity) return callMethod(ctx, 'notFound', CONTEXT, 'Not Found')
    const sanitized = await callMethod(this, 'sanitizeOutput', CONTROLLER, entity, ctx)
    return callMethod(this, 'transformResponse', CONTROLLER, sanitized)
  },
}))
