import type { Core } from '@strapi/strapi'
import { READ_ACTIONS as MICELIO_READ_ACTIONS } from '@micelio/strapi-plugin-core/strapi-server'
import { callMethod, listOf } from '../utils/shape'
import { fieldOf } from './stored-value'

const TOKEN_UID = 'admin::api-token'
const ENCRYPTION_SERVICE = 'admin::encryption'

/** A Custom API token an instance creates from an environment variable. */
export interface EnvToken {
  /** Variable holding the access key, shared with whoever uses the token. */
  env: string
  name: string
  description: string
  permissions: string[]
}

/**
 * The read of the core's reusable blocks, `GET /api/reusable-blocks` (core 0.6.1, ADR-0022 of
 * micelio, section 1): without it a page's `section.reusable` answers without its `reusableBlock`
 * relation. The core's `READ_ACTIONS` does not list it, so both read tokens add it here.
 */
const REUSABLE_BLOCK_READ_ACTION = 'plugin::micelio.reusable-block.find'

/** Name of the frontend server's Custom API token. */
export const FRONTEND_TOKEN_NAME = 'frontend'

/**
 * What the frontend reads and writes through Strapi, as listed in micelio's
 * `docs/security.md` ("Permissions of the API token"). Keep both in step.
 */
export const FRONTEND_TOKEN_PERMISSIONS = [
  'api::article.article.find',
  ...MICELIO_READ_ACTIONS,
  REUSABLE_BLOCK_READ_ACTION,
  'api::about.about.find',
  'api::site-setting.site-setting.find',
  'api::page.page.find',
  'api::author.author.find',
  'plugin::comments.client.findAllInHierarchy',
  'plugin::comments.client.findAllFlat',
  'plugin::comments.client.post',
  // The preview's system grant (micelio ADR 0019), registered by the core plugin: the CMS measures a
  // draft at publish through the frontend, which reads it with this token, even when the preview is
  // off. Never `.exchange`: that stays an opt-in of the sites that turn the preview on.
  'plugin::micelio.preview.draft',
  // The site's slug redirects, `GET /api/micelio/redirects` (core 0.4.0): the frontend reads them to
  // answer a moved page, and logs that the token "needs plugin::micelio.redirects.find" without it.
  // Read only; the build token holds it too (`BUILD_TOKEN_PERMISSIONS`).
  'plugin::micelio.redirects.find',
  'api::subscriber.subscriber.find',
  'api::subscriber.subscriber.lookup',
  'api::subscriber.subscriber.create',
  'api::subscriber.subscriber.update',
  'api::subscriber.subscriber.delete',
]

/** The preview's exchange action: the frontend trades an admin's one-use token for a grant with it. */
export const PREVIEW_EXCHANGE_ACTION = 'plugin::micelio.preview.exchange'

/**
 * The frontend token of an instance that shows the preview: the default list plus the preview's
 * exchange. The demo (`MICELIO_DEMO=true`, `compose.demo.yml` sets the frontend's admin origin) and
 * a site that sets `MICELIO_PREVIEW=true` get it; no other instance does.
 */
export const PREVIEW_FRONTEND_TOKEN_PERMISSIONS = [
  ...FRONTEND_TOKEN_PERMISSIONS,
  PREVIEW_EXCHANGE_ACTION,
]

/** Name of the static build's Custom API token. */
export const BUILD_TOKEN_NAME = 'build'

/**
 * What a static build reads (micelio ADR 0006, section 7): published content
 * and the site's redirects only. API tokens never get drafts
 * (`src/utils/drafts-access.ts`), and this one cannot write anything.
 */
export const BUILD_TOKEN_PERMISSIONS = [
  'api::article.article.find',
  ...MICELIO_READ_ACTIONS,
  REUSABLE_BLOCK_READ_ACTION,
  'api::about.about.find',
  'api::site-setting.site-setting.find',
  'api::page.page.find',
  'api::author.author.find',
  // The static build reads `GET /api/micelio/redirects` once to write `_redirects` (micelio
  // `modules/static-routes.ts`); without it the build warns and writes no `_redirects`.
  'plugin::micelio.redirects.find',
]

/** Definition of the frontend token, created from `FRONTEND_API_TOKEN`. */
export const FRONTEND_TOKEN: EnvToken = {
  env: 'FRONTEND_API_TOKEN',
  name: FRONTEND_TOKEN_NAME,
  description: 'Frontend server (FRONTEND_API_TOKEN)',
  permissions: FRONTEND_TOKEN_PERMISSIONS,
}

/** Definition of the static build token, created from `BUILD_API_TOKEN`. */
const BUILD_TOKEN: EnvToken = {
  env: 'BUILD_API_TOKEN',
  name: BUILD_TOKEN_NAME,
  description: 'Static build, read-only (BUILD_API_TOKEN)',
  permissions: BUILD_TOKEN_PERMISSIONS,
}

/** Shortest access key accepted: a guessable token would open the subscribers. */
const MIN_KEY_LENGTH = 32

/** `disabled`: the variable is unset; `created`, `updated`: the token was written; `unchanged`: key and permissions already match. */
export type EnvTokenReport = 'disabled' | 'created' | 'updated' | 'unchanged'

/**
 * When the token's variable is set, makes sure a Custom API token with that
 * name exists whose access key is the variable's value, with exactly its
 * permissions. Strapi only generates random keys, so the token is created and
 * its key replaced (hash, and the encrypted copy the admin panel shows). Lets
 * an instance hand the same secret to the CMS and to whoever uses the token
 * (the frontend's `NUXT_STRAPI_API_TOKEN`, a build's secret) without a
 * manual step, and resets permissions someone widened. Unset, it does
 * nothing: production keeps its tokens created by hand. Idempotent.
 *
 * @remarks
 * Strapi refuses a token that names an action no installed plugin registers,
 * and the boot stops.
 */
export async function ensureEnvToken(
  strapi: Core.Strapi,
  token: EnvToken
): Promise<EnvTokenReport> {
  const accessKey = process.env[token.env]?.trim()
  if (!accessKey) return 'disabled'
  if (accessKey.length < MIN_KEY_LENGTH) {
    throw new Error(`${token.env} must be at least ${MIN_KEY_LENGTH} characters long`)
  }

  const { permissions } = token

  const tokens: unknown = strapi.service(TOKEN_UID)
  const hashed = callMethod(tokens, 'hash', TOKEN_UID, accessKey)
  const encryption: unknown = strapi.service(ENCRYPTION_SERVICE)
  const keyFields = {
    accessKey: hashed,
    encryptedKey: callMethod(encryption, 'encrypt', ENCRYPTION_SERVICE, accessKey),
  }

  const existing: unknown = await callMethod(tokens, 'getByName', TOKEN_UID, token.name)
  if (!existing) {
    const created: unknown = await callMethod(tokens, 'create', TOKEN_UID, {
      name: token.name,
      description: token.description,
      type: 'custom',
      lifespan: null,
      permissions,
    })
    const id = fieldOf(created, 'id', TOKEN_UID)
    await strapi.db.query(TOKEN_UID).update({ where: { id }, data: keyFields })
    return 'created'
  }

  const row: unknown = await strapi.db.query(TOKEN_UID).findOne({
    where: { id: fieldOf(existing, 'id', TOKEN_UID) },
    populate: ['permissions'],
  })
  const granted = listOf(fieldOf(row, 'permissions', TOKEN_UID) ?? [], TOKEN_UID)
  const actions = granted.map((permission) => fieldOf(permission, 'action', TOKEN_UID)).sort()
  const samePermissions =
    fieldOf(row, 'type', TOKEN_UID) === 'custom' &&
    actions.length === permissions.length &&
    [...permissions].sort().every((action, index) => actions[index] === action)
  const sameKey = fieldOf(row, 'accessKey', TOKEN_UID) === hashed
  if (sameKey && samePermissions) return 'unchanged'

  const id = fieldOf(row, 'id', TOKEN_UID)
  if (!samePermissions) {
    await callMethod(tokens, 'update', TOKEN_UID, id, { type: 'custom', permissions })
  }
  if (!sameKey) {
    await strapi.db.query(TOKEN_UID).update({ where: { id }, data: keyFields })
  }
  return 'updated'
}

/** Whether the instance keeps the preview's exchange on the frontend token: the demo or a site that opted in. */
const isPreviewExchangeGranted = (): boolean =>
  process.env.MICELIO_DEMO === 'true' || process.env.MICELIO_PREVIEW === 'true'

/**
 * The frontend's token, from `FRONTEND_API_TOKEN`.
 *
 * @remarks
 * With `MICELIO_DEMO=true` or `MICELIO_PREVIEW=true` (exactly `true`, anything else is off) the token
 * also has the preview's exchange (`PREVIEW_FRONTEND_TOKEN_PERMISSIONS`) on every boot; `static` and
 * `landing` have no drafts to preview, and any other instance keeps the default list.
 */
export const ensureFrontendToken = (strapi: Core.Strapi): Promise<EnvTokenReport> =>
  ensureEnvToken(
    strapi,
    isPreviewExchangeGranted()
      ? { ...FRONTEND_TOKEN, permissions: PREVIEW_FRONTEND_TOKEN_PERMISSIONS }
      : FRONTEND_TOKEN
  )

/** The static build's read-only token, from `BUILD_API_TOKEN`. */
export const ensureBuildToken = (strapi: Core.Strapi): Promise<EnvTokenReport> =>
  ensureEnvToken(strapi, BUILD_TOKEN)
