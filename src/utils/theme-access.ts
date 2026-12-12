import { isDeepStrictEqual } from 'node:util'
import type { Core } from '@strapi/strapi'
import { errors } from '@strapi/utils'
import { SITE_UID } from '@micelio/strapi-plugin-core/strapi-server'
import { SUPER_ADMIN_ROLE_CODE, THEMES_MANAGE_PERMISSION } from '../constants/theme-registry'

type Fields = Record<string, unknown>

interface RequestState {
  auth?: { strategy?: { name?: string } }
  user?: { roles?: { code?: string }[] }
  userAbility?: { can(action: string): boolean }
  route?: { info?: { pluginName?: string } }
}

/** What a Document Service write carries, as far as the guard reads it. */
interface WriteParams {
  data?: Fields
  documentId?: string
  locale?: string
}

/** The part of the Content Manager's permission checker that drops what a role may not write. */
interface PermissionChecker {
  sanitizeCreateInput(data: Fields): Promise<Fields>
  sanitizeUpdateInput(entity: Fields): (data: Fields) => Promise<Fields>
}

/** The Content Manager's populate of every relation and component of a type, at any depth. */
type PopulateBuilder = (uid: string) => {
  populateDeep(): { build(): Promise<Record<string, never>> }
}

/** The part of the i18n plugin that copies what every language of a document shares, without row ids. */
interface SharedFields {
  copyNonLocalizedAttributes(model: unknown, entry: Fields): Fields
}

/** The Document Service actions whose `params.data` is written to the document (`clone` copies the source, then applies `data`). */
const WRITES = new Set(['create', 'update', 'clone'])

/** The plugin whose routes save a form that a person sent, so it can be refused. */
const CONTENT_MANAGER = 'content-manager'

const isRecord = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Whether the admin session is the Super Admin's, or of a role with the themes permission. */
const mayChangeTheme = (state: RequestState): boolean =>
  state.user?.roles?.some((role) => role.code === SUPER_ADMIN_ROLE_CODE) === true ||
  state.userAbility?.can(THEMES_MANAGE_PERMISSION) === true

/**
 * The values of a component, to compare two of them: every field of its schema and nothing else (no
 * row id, no `__temp_key__` of the admin's form), with `null` for an empty or absent one. Accent
 * overrides are sorted by mode, as the Customize page sends them: their order means nothing.
 */
function valuesOf(strapi: Core.Strapi, uid: string, component: unknown): Fields {
  const fields = isRecord(component) ? component : {}
  const { attributes } = strapi.getModel(uid as never) as unknown as {
    attributes: Record<string, { type: string; component?: string; repeatable?: boolean }>
  }
  const read = ([name, attribute]: [string, (typeof attributes)[string]]): [string, unknown] => {
    const value = fields[name]
    if (attribute.type !== 'component' || !attribute.component) {
      return [name, value === undefined || value === '' ? null : value]
    }
    const inner = attribute.component
    if (!attribute.repeatable) return [name, valuesOf(strapi, inner, value)]
    const items = (Array.isArray(value) ? value : []).map((item) => valuesOf(strapi, inner, item))
    return [name, items.sort((a, b) => String(a.mode).localeCompare(String(b.mode)))]
  }
  return Object.fromEntries(Object.entries(attributes).map(read))
}

/**
 * The stored row a write starts from: the site it names, or the source of a clone, in its locale, and
 * whether the site has that locale. The i18n plugin gives every save of the Content Manager a locale,
 * the default one when the request names none.
 */
async function storedSite(
  strapi: Core.Strapi,
  action: string,
  params: WriteParams
): Promise<{ site: Fields; hasLocale: boolean }> {
  const documentId = action === 'create' ? params.data?.documentId : params.documentId
  if (!documentId) return { site: {}, hasLocale: false }
  const builder = strapi.plugin(CONTENT_MANAGER).service('populate-builder') as PopulateBuilder
  const populate = await builder(SITE_UID).populateDeep().build()
  const rows = (await strapi.db.query(SITE_UID).findMany({
    where: { documentId: String(documentId) },
    populate,
  })) as Fields[]
  const row = rows.find(({ locale }) => locale === params.locale)
  // The theme is not localized: a locale the site does not have yet starts from the same one.
  return { site: row ?? rows[0] ?? {}, hasLocale: row !== undefined }
}

/**
 * Takes the theme out of a write, so the site keeps the one it has. An update without `theme` and a
 * clone keep it by themselves; a create on a site that already exists is given the stored one.
 */
async function keepTheme(strapi: Core.Strapi, action: string, params: WriteParams): Promise<void> {
  const { data } = params
  if (!data) return
  delete data.theme
  if (action !== 'create' || !data.documentId) return
  const shared = strapi.plugin('i18n').service('content-types') as SharedFields
  const { site } = await storedSite(strapi, action, params)
  const { theme } = shared.copyNonLocalizedAttributes(strapi.contentType(SITE_UID), site)
  if (theme) data.theme = theme
}

/**
 * Whether saving `sent` would change the theme of the site.
 *
 * @remarks
 * The stored theme is narrowed to the fields the role may write, as Strapi narrowed `sent`, so what
 * Strapi removed is not a difference: the fields it may update when the site has the locale of an
 * update, and the ones it may create when the write adds a row. `sent` is narrowed the same way,
 * because the core completes it before this guard with the stored value of each field that a caller
 * without the permission left out. A field `sent` leaves out stays as it is when Strapi merges (a
 * clone, or an update that names the stored row) and is emptied when Strapi writes a new row.
 */
async function wouldChangeTheme(
  strapi: Core.Strapi,
  context: { action: string; params: WriteParams; checker: PermissionChecker },
  sent: unknown
): Promise<boolean> {
  const { action, params, checker } = context
  const { site, hasLocale } = await storedSite(strapi, action, params)
  const narrow =
    action === 'update' && hasLocale
      ? checker.sanitizeUpdateInput(site)
      : checker.sanitizeCreateInput
  const { theme } = await narrow({ theme: site.theme ?? null })
  const stored = isRecord(theme) ? theme : {}
  const { theme: written } = await narrow({ theme: sent })
  const isMerged =
    isRecord(written) &&
    (action === 'clone' ||
      (action === 'update' && written.id !== undefined && written.id === stored.id))
  const { component } = strapi.contentType(SITE_UID).attributes.theme as { component: string }
  return !isDeepStrictEqual(
    valuesOf(strapi, component, isMerged ? { ...stored, ...written } : written),
    valuesOf(strapi, component, stored)
  )
}

/**
 * Keeps the theme of the site writable by the Super Admin, and by a role to which a Super Admin gave
 * the permission `plugin::micelio.themes.manage`, at the moment of the write.
 *
 * @remarks
 * The stored field permissions (`restrictThemeToSuperAdmin`) are applied at boot, so a role created
 * or edited in the admin could change the theme until the next restart, and the permissions of an
 * admin API token are not tied to a role at all. This Document Service middleware closes both.
 * During a request, a `create`, `update` or `clone` that carries no `theme` keeps the stored one, in
 * every language of the site, and one that carries it is:
 *
 * - refused (403) when the caller is an API token of any kind, whatever its permissions;
 * - left alone when the admin session may change the theme;
 * - refused (403, naming the permission) when another admin session saves it in the Content Manager
 *   and it would change the theme. Nothing of the save is stored;
 * - saved with the stored theme otherwise: the form sent the stored theme back, or the write is not
 *   one of the Content Manager and the core, whose guard runs first, let it through (it refuses a
 *   change of the pin or of the installed themes by a caller without the permission).
 *
 * Calls outside a request (boot, seeding, cron) are left alone.
 */
export function restrictThemeWrites(strapi: Core.Strapi): void {
  strapi.documents.use(async (context, next) => {
    if (context.uid !== SITE_UID || !WRITES.has(context.action)) return next()
    const params = context.params as WriteParams
    const { data } = params
    if (!data) return next()

    const request = strapi.requestContext.get()
    const state = request?.state as RequestState | undefined
    if (!state) return next()

    const isFromForm = state.route?.info?.pluginName === CONTENT_MANAGER
    const body = (request?.request.body ?? {}) as Fields
    // On a create that names an existing site and sends no theme, the core puts the stored one in
    // `data` before this guard: nobody sent it.
    const isFilledByCore = isFromForm && context.action === 'create' && !('theme' in body)
    if (!('theme' in data) || isFilledByCore) {
      await keepTheme(strapi, context.action, params)
      return next()
    }
    if (state.auth?.strategy?.name !== 'admin') {
      throw new errors.ForbiddenError('An API token may not change the theme of a site')
    }
    const isAllowed = mayChangeTheme(state)
    if (!isFromForm) {
      if (!isAllowed) await keepTheme(strapi, context.action, params)
      return next()
    }

    const checker = strapi
      .plugin(CONTENT_MANAGER)
      .service('permission-checker')
      .create({ userAbility: state.userAbility, model: SITE_UID }) as PermissionChecker
    // Strapi adds an empty value to a clone for each field the role may not write, so the theme a
    // person sent is read from the body: with none, the clone keeps the theme of its source.
    const sent = context.action === 'clone' ? await checker.sanitizeCreateInput(body) : data
    const isSent = 'theme' in sent
    if (isSent && isAllowed) return next()
    if (isSent) {
      const write = { action: context.action, params, checker }
      if (await wouldChangeTheme(strapi, write, sent.theme)) {
        // Not `ForbiddenError`: Strapi answers it with "Forbidden" and drops the message.
        throw new errors.PolicyError(
          `Changing the theme of a site needs the permission "Change the theme of a site" (${THEMES_MANAGE_PERMISSION}). Nothing was saved.`
        )
      }
    }
    await keepTheme(strapi, context.action, params)
    return next()
  })
}
