/**
 *  article-stat controller
 */

import { factories } from '@strapi/strapi'
import { ARTICLE_STAT_UID } from '../../../constants/uids'
import type { PopularPeriod } from '../../../types/article-stat'
import { callMethod, memberOf } from '../../../utils/shape'
import { POPULAR_DEFAULT_LIMIT } from '../services/article-stat'

const PERIODS: readonly PopularPeriod[] = ['30d', 'all']
const SERVICE = 'the article-stat service'
const CONTEXT = 'the request context'

const isPeriod = (value: unknown): value is PopularPeriod =>
  PERIODS.some((period) => period === value)

export default factories.createCoreController(ARTICLE_STAT_UID, ({ strapi }) => ({
  /** GET /api/articles/popular?locale=…&period=30d|all&limit=… */
  async popular(ctx) {
    const { locale, period, limit }: Record<string, unknown> = ctx.query
    const resolvedPeriod = typeof period === 'string' && period ? period : '30d'
    if (!isPeriod(resolvedPeriod)) {
      return callMethod(ctx, 'badRequest', CONTEXT, `period must be one of ${PERIODS.join(', ')}`)
    }

    const result = await callMethod(strapi.service(ARTICLE_STAT_UID), 'popular', SERVICE, {
      locale: typeof locale === 'string' && locale ? locale : undefined,
      period: resolvedPeriod,
      limit: Number.parseInt(String(limit), 10) || POPULAR_DEFAULT_LIMIT,
    })
    return {
      data: memberOf(result, 'data', SERVICE),
      meta: {
        period: resolvedPeriod,
        locale: memberOf(result, 'locale', SERVICE),
        syncedAt: memberOf(result, 'syncedAt', SERVICE),
      },
    }
  },

  /** GET /article-stats/summary (admin API, see src/index.ts) */
  async summary() {
    return { data: await callMethod(strapi.service(ARTICLE_STAT_UID), 'summary', SERVICE) }
  },
}))
