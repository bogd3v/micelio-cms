import type { Core } from '@strapi/strapi'
import { SITE_UID } from '@micelio/strapi-plugin-core/strapi-server'
import { storedDefaultLocale } from '../utils/i18n-locales'
import { isRecord, localeOf, memberOf, stringOf } from '../utils/shape'

const SITE_SETTING_UID = 'api::site-setting.site-setting'

/** The `url` regex of the core's `site` schema; a value outside it would fail the write. */
const SITE_URL_PATTERN = /^https?:\/\/\S+$/

/** The origin (scheme, host, port) of an `http(s)` URL, or null when it is not one. */
function originOf(value: unknown): string | null {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value.trim())
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    return SITE_URL_PATTERN.test(url.origin) ? url.origin : null
  } catch {
    return null
  }
}

/**
 * Gives the default site the frontend's origin when it has no `url`, so the preview and the
 * frontend checks of `@micelio/strapi-plugin-core` have a frontend to reach.
 *
 * @remarks
 * The core creates the default site with no `url`. The origin comes from the `url` of
 * the single type `api::site-setting` in the default locale, else from `FRONTEND_URL` as the environment holds
 * it (no development default: an unset variable leaves the site empty). A value that is not an
 * `http(s)` URL is ignored. A site that already has a `url` is never touched: the admin owns it
 * afterwards. The single type is retired and is only read here, for a database upgraded from 0.6
 * that still holds its `url`; a new instance has no rows in it, so its origin is `FRONTEND_URL`.
 *
 * @returns The origin written, or `null` when nothing was written.
 */
export async function ensureDefaultSiteUrl(strapi: Core.Strapi): Promise<string | null> {
  const rows: unknown[] = await strapi.db.query(SITE_UID).findMany({
    where: { isDefault: true },
    select: ['documentId', 'locale', 'url'],
  })
  const [firstRow] = rows
  if (!firstRow || rows.some((row) => memberOf(row, 'url', SITE_UID))) return null

  const defaultLocale = await storedDefaultLocale(strapi)
  const setting: unknown = await strapi.db
    .query(SITE_SETTING_UID)
    .findOne({ where: { locale: defaultLocale }, select: ['url'] })

  const origin =
    originOf(isRecord(setting) ? setting.url : undefined) ?? originOf(process.env.FRONTEND_URL)
  if (!origin) return null

  // `url` is not localized, so Strapi writes it to every locale of the site.
  const row =
    rows.find((candidate) => memberOf(candidate, 'locale', SITE_UID) === defaultLocale) ?? firstRow
  await strapi.documents(SITE_UID).update({
    documentId: stringOf(memberOf(row, 'documentId', SITE_UID), SITE_UID),
    locale: localeOf(memberOf(row, 'locale', SITE_UID), SITE_UID),
    data: { url: origin },
  })
  return origin
}
