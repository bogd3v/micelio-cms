import type { Core } from '@strapi/strapi'
import type { Knex } from 'knex'
import { SITE_UID } from '@micelio/strapi-plugin-core/strapi-server'
import { componentAttributes } from '../utils/components'
import { storedDefaultLocale } from '../utils/i18n-locales'
import { isRecord, localeOf, memberOf, stringOf } from '../utils/shape'

// Self-contained on purpose (standard, section 6): the single type and the markers are named here
// so the step keeps working after `api::site-setting` is retired (ADR-0017, amendment of
// 2026-10-26, D6).
const SITE_SETTING_UID = 'api::site-setting.site-setting'
const MARKER = { type: 'core', name: 'migrations', key: 'site-settings-to-site' }
const VERSION = 1
/** The attribute whose copy bypasses the Document Service (see `copySiteSettingsToSite`). */
const FEDIVERSE_ATTRIBUTE = 'fediverse'

/** Locales the core writes its default site in, as `ensureDefaultSite` of the core does. */
const SITE_LOCALES = ['en', 'es']
/** The name the core gives the default site it creates. */
const CORE_DEFAULT_NAME = 'Micelio'

interface Attribute {
  type: string
  component?: string
  repeatable?: boolean
  multiple?: boolean
  pluginOptions?: object
}

type Attributes = Record<string, Attribute>
type Row = Record<string, unknown>

/** The part of a type's documents this step calls. */
interface Documents {
  findFirst(params: { locale: string; populate: Row }): Promise<unknown>
  findOne(params: { documentId: string; locale: string; populate: Row }): Promise<unknown>
  update(params: { documentId: string; locale: string; data: Row }): Promise<unknown>
}

/** What the step did, for the boot log. */
export interface SiteSettingsCopyReport {
  /** Locales of the single type that were visited. */
  locales: string[]
  /** Attributes written, as `<locale>.<attribute>`. */
  written: string[]
  /** Attributes the site refused, as `<locale>.<attribute>`; the marker is not set while any. */
  failed: string[]
}

/** What Strapi adds to every type; the single type does not declare them and they are not copied. */
const SYSTEM_ATTRIBUTES = new Set([
  'id',
  'documentId',
  'createdAt',
  'updatedAt',
  'publishedAt',
  'createdBy',
  'updatedBy',
  'locale',
  'localizations',
])

const isLocalized = ({ pluginOptions }: Attribute): boolean =>
  isRecord(pluginOptions) && isRecord(pluginOptions.i18n) && pluginOptions.i18n.localized === true

/** The `populate` that reaches every media, relation and component of `attributes`, nested too. */
function populateFor(strapi: Core.Strapi, attributes: Attributes): Record<string, unknown> {
  const populate: Record<string, unknown> = {}
  for (const [name, attribute] of Object.entries(attributes)) {
    if (attribute.type === 'media' || attribute.type === 'relation') {
      populate[name] = true
    } else if (attribute.type === 'component') {
      const nested = populateFor(strapi, componentAttributes(strapi, String(attribute.component)))
      populate[name] = Object.keys(nested).length > 0 ? { populate: nested } : true
    }
  }
  return populate
}

/** True for a value that holds nothing: no value, an empty string or list, a component of those. */
function isEmpty(value: unknown): boolean {
  if (value === null || value === undefined || value === '') return true
  if (Array.isArray(value)) return value.every(isEmpty)
  if (typeof value === 'object') {
    return Object.entries(value).every(([key, nested]) => key === 'id' || isEmpty(nested))
  }
  return false
}

/** True when every flag of a `site.modules` value is on: what the core creates the site with. */
function isCoreDefaultModules(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false
  return Object.entries(value).every(([key, flag]) => key === 'id' || flag === true)
}

/**
 * Turns a value read with `populate` into the input of a write: no row ids, media and relations
 * named by id and `documentId`.
 */
function inputFor(strapi: Core.Strapi, attribute: Attribute, value: unknown): unknown {
  if (attribute.type === 'media') {
    if (Array.isArray(value)) return value.map((file) => memberOf(file, 'id', 'a media'))
    return memberOf(value, 'id', 'a media')
  }
  if (attribute.type === 'relation') {
    return memberOf(value, 'documentId', 'a relation')
  }
  if (attribute.type === 'component') {
    const nested: Attributes = componentAttributes(strapi, String(attribute.component))
    const entryInput = (entry: unknown): Row => {
      const input: Row = {}
      for (const [name, child] of Object.entries(nested)) {
        const childValue = memberOf(entry, name, 'a component')
        if (childValue === null || childValue === undefined) continue
        input[name] = inputFor(strapi, child, childValue)
      }
      return input
    }
    return Array.isArray(value)
      ? value.map((entry: unknown) => entryInput(entry))
      : entryInput(value)
  }
  return value
}

/**
 * Whether the default site already holds a value of its own for an attribute, as opposed to none
 * or what the core gave it when it created the site.
 */
function siteHoldsValue(name: string, value: unknown, defaultLocale: unknown): boolean {
  if (isEmpty(value)) return false
  if (name === 'name') return value !== CORE_DEFAULT_NAME
  if (name === 'modules') return !isCoreDefaultModules(value)
  if (name === 'defaultLocale')
    return value !== (SITE_LOCALES.find((locale) => locale === defaultLocale) ?? 'en')
  return true
}

/**
 * Copies every attribute of `api::site-setting` into the default site (`plugin::micelio.site`), per
 * locale, once (ADR-0017, section 4, and D3 of the amendment of 2026-10-26).
 *
 * @remarks
 * The single type stays where it is and the readers keep reading it: this only fills the site. The
 * attributes are the ones the single type declares, so a field added to it later is copied too;
 * media, components and the `homePage` relation travel with them. A localized attribute is copied
 * in each locale of the single type (the site gets the locale it lacks), a non-localized one from
 * the default locale. A value the site already holds is never overwritten: an attribute is written
 * only when the site's is empty, or is what the core gave the site when it created it (the name
 * `Micelio`, every module on, the default locale). A store marker records that it ran, so the later
 * edits of the single type are not copied again and a second boot writes nothing. Runs after
 * `ensureDefaultSiteUrl`, which gives the site the origin of the frontend as its `url`.
 *
 * The `fediverse` profile is written below the Document Service (`strapi.db`), because the fediverse
 * package's username lock, a Document Service middleware, refuses an empty username becoming a value
 * once the default site has a follower. The rest goes through the Document Service.
 *
 * Three failures are logged and retried, not thrown, since nothing reads the copy yet: the default
 * site lacks an attribute of the single type (the installed core is older than the single type
 * needs: nothing is written), no site has `isDefault`, or the site refuses a value. The step logs
 * with `strapi.log.error`, naming the attributes and never their values, and leaves the marker
 * unset so the next boot tries again; a value already written is then left alone. While a value
 * stays refused the marker is never set. A read that fails (`findFirst`, the site's `findOne`, the
 * default locale, a component schema) is not caught and still stops the boot, and so does a row, a
 * value or a service answer without the shape the step reads (a `TypeError` that names its source).
 *
 * @returns What was written and refused, or `null` when it had already run, there is nothing to
 * copy or it could not start.
 */
export async function copySiteSettingsToSite(
  strapi: Core.Strapi
): Promise<SiteSettingsCopyReport | null> {
  if (await strapi.store.get(MARKER)) return null

  const source: { attributes: Attributes } = strapi.contentType(SITE_SETTING_UID)
  const target: { attributes: Attributes } = strapi.contentType(SITE_UID)
  // The single type's own attributes: the runtime schema adds the system fields to them.
  const sourceAttributes = Object.fromEntries(
    Object.entries(source.attributes).filter(([name]) => !SYSTEM_ATTRIBUTES.has(name))
  )
  // `missing` below stops the copy when the site lacks one of the single type's attributes.
  const targetAttributes = target.attributes
  const missing = Object.keys(sourceAttributes).filter((name) => !(name in targetAttributes))
  if (missing.length > 0) {
    strapi.log.error(
      `[sites] the default site has no attribute for ${missing.join(', ')} of the site settings: update @micelio/strapi-plugin-core; nothing was copied`
    )
    return null
  }

  const rows: unknown[] = await strapi.db
    .query(SITE_SETTING_UID)
    .findMany({ select: ['documentId', 'locale'] })
  if (rows.length === 0) return null
  const site: unknown = await strapi.db
    .query(SITE_UID)
    .findOne({ where: { isDefault: true }, select: ['documentId'] })
  if (!site) {
    strapi.log.error('[sites] there is no default site to copy the site settings into')
    return null
  }
  const documentId = stringOf(memberOf(site, 'documentId', SITE_UID), SITE_UID)
  const siteRows: unknown[] = await strapi.db
    .query(SITE_UID)
    .findMany({ where: { documentId }, select: ['locale'] })
  const siteLocales = siteRows.map((row) => localeOf(memberOf(row, 'locale', SITE_UID), SITE_UID))

  const defaultLocale = await storedDefaultLocale(strapi)
  // The default locale first: it carries the attributes that are not localized.
  const locales = rows
    .map((row) => memberOf(row, 'locale', SITE_SETTING_UID))
    // Sorted as stored: a missing default locale (`null`) matches a row that has none.
    .sort((a, b) => Number(b === defaultLocale) - Number(a === defaultLocale))
    .map((locale) => localeOf(locale, SITE_SETTING_UID))

  const settings: Pick<Documents, 'findFirst'> = strapi.documents(SITE_SETTING_UID)
  const sites: Pick<Documents, 'findOne' | 'update'> = strapi.documents(SITE_UID)
  const populate = populateFor(strapi, sourceAttributes)

  const report: SiteSettingsCopyReport = { locales, written: [], failed: [] }
  const readSite = async (locale: string): Promise<Row | null> => {
    const row = await sites.findOne({ documentId, locale, populate })
    return isRecord(row) ? row : null
  }
  const write = async (locale: string, data: Row): Promise<void> => {
    await sites.update({ documentId, locale, data })
  }
  // The attribute is not localized, so every row of the site shares it: each is written.
  const writeBelow = async (profile: unknown): Promise<void> => {
    // `missing` above stopped the copy when the site lacks an attribute of the single type, so the
    // site has this one; spreading it adds no branch.
    const component = String({ ...targetAttributes[FEDIVERSE_ATTRIBUTE] }.component)
    const rows: unknown[] = await strapi.db
      .query(SITE_UID)
      .findMany({ where: { documentId }, select: ['id'] })
    const metadata: unknown = strapi.db.metadata.get(SITE_UID).attributes[FEDIVERSE_ATTRIBUTE]
    const joinTable = memberOf(metadata, 'joinTable', SITE_UID)
    const link = stringOf(memberOf(joinTable, 'name', SITE_UID), SITE_UID)
    // At the database layer a component is a row of its own, linked to the site's row. One
    // transaction: a failure leaves no row filled, so the retry of the next boot finds none held.
    await strapi.db.transaction(async ({ trx }: { trx: Knex.Transaction }) => {
      for (const row of rows) {
        const id = memberOf(row, 'id', SITE_UID)
        const created: unknown = await strapi.db.query(component).create({ data: profile })
        await strapi.db.query(SITE_UID).update({
          where: { id },
          data: { [FEDIVERSE_ATTRIBUTE]: memberOf(created, 'id', component) },
        })
        // The Document Service names the component's type in the link; the database layer does not.
        await strapi.db
          .connection(link)
          .where({ entity_id: id, field: FEDIVERSE_ATTRIBUTE })
          .update({ component_type: component })
          .transacting(trx)
      }
    })
  }
  let profile: unknown
  let profileLocale = ''
  for (const locale of locales) {
    const first = locale === locales[0]
    const from = await settings.findFirst({ locale, populate })
    if (!isRecord(from)) continue
    // A localized value is held by the site's row of the same locale. A value that is not localized
    // is shared by the rows, so any row of the site holds it, even when none is in this locale.
    const own = siteLocales.includes(locale) ? await readSite(locale) : null
    const [anyLocale] = siteLocales
    const shared = own ?? (anyLocale === undefined ? null : await readSite(anyLocale))
    const data: Row = {}
    for (const [name, attribute] of Object.entries(sourceAttributes)) {
      if (!first && !isLocalized(attribute)) continue
      const value = from[name]
      if (isEmpty(value)) continue
      const held = isLocalized(attribute) ? own : shared
      if (held && siteHoldsValue(name, held[name], defaultLocale)) continue
      data[name] = inputFor(strapi, attribute, value)
    }
    // The fediverse profile is written below the Document Service, after the loop (see below).
    if (FEDIVERSE_ATTRIBUTE in data) {
      profile = data[FEDIVERSE_ATTRIBUTE]
      profileLocale = locale
      delete data[FEDIVERSE_ATTRIBUTE]
    }
    if (Object.keys(data).length === 0) continue
    try {
      await write(locale, data)
      report.written.push(...Object.keys(data).map((name) => `${locale}.${name}`))
    } catch {
      // One refused value must not keep the rest out: try each attribute on its own.
      for (const [name, value] of Object.entries(data)) {
        try {
          await write(locale, { [name]: value })
          report.written.push(`${locale}.${name}`)
        } catch (error) {
          report.failed.push(`${locale}.${name}`)
          strapi.log.error(
            `[sites] the default site refused ${locale}.${name} of the site settings (${error instanceof Error ? error.name : 'error'})`
          )
        }
      }
    }
  }

  // Last, so no Document Service write after it can reset it. The package's username lock is a
  // Document Service middleware that counts an empty username becoming a value as a change and
  // refuses it once the default site has a follower, which the package's own boot step may have
  // given it before this step runs.
  if (profile !== undefined) {
    try {
      await writeBelow(profile)
      report.written.push(`${profileLocale}.${FEDIVERSE_ATTRIBUTE}`)
    } catch (error) {
      report.failed.push(`${profileLocale}.${FEDIVERSE_ATTRIBUTE}`)
      strapi.log.error(
        `[sites] could not write ${profileLocale}.${FEDIVERSE_ATTRIBUTE} of the site settings into the default site (${error instanceof Error ? error.name : 'error'})`
      )
    }
  }

  if (report.failed.length > 0) return report
  await strapi.store.set({ ...MARKER, value: { version: VERSION } })
  return report
}
