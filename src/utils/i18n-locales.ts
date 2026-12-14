import type { Core } from '@strapi/strapi'
import { callMethod, listOf, memberOf, stringOf } from './shape'

const SOURCE = "the i18n plugin's locales service"

function localesService(strapi: Core.Strapi): unknown {
  return strapi.plugin('i18n').service('locales')
}

/**
 * The default locale as the i18n plugin answers it: a code, or `null` when its setting is missing.
 * Handed on as it is, so each caller does with it what the database and the Document Service do.
 *
 * @throws `TypeError` when the plugin's service cannot be asked for it.
 */
export async function storedDefaultLocale(strapi: Core.Strapi): Promise<unknown> {
  return callMethod(localesService(strapi), 'getDefaultLocale', SOURCE)
}

/**
 * The codes of the configured locales.
 *
 * @throws `TypeError` when the i18n plugin does not answer with a list of locales.
 */
export async function localeCodes(strapi: Core.Strapi): Promise<string[]> {
  const locales = listOf(await callMethod(localesService(strapi), 'find', SOURCE), SOURCE)
  return locales.map((locale) => stringOf(memberOf(locale, 'code', SOURCE), SOURCE))
}
