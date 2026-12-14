import type { Core } from '@strapi/strapi'
import { SITE_UID } from '@micelio/strapi-plugin-core/strapi-server'
import { frontendBaseUrl } from '../utils/frontend-url'
import { isRecord, memberOf } from '../utils/shape'

const ROLE_UID = 'plugin::users-permissions.role'
const PERMISSION_UID = 'plugin::users-permissions.permission'
// DELETE /api/users/me (src/extensions/users-permissions). Never `user.destroy`:
// that one deletes any user by id. Public has it too so that a request without
// a JWT reaches the controller and gets a 401; the controller only ever deletes
// the user of the JWT.
const DELETE_ME_ACTION = 'plugin::users-permissions.user.destroyMe'
const DELETE_ME_ROLES = ['public', 'authenticated', 'editor']
// Marks that the defaults below were written once; from then on the admin
// panel (Users & Permissions → Advanced settings, Email templates) owns them.
const MARKER = { type: 'core', name: 'migrations', key: 'account-settings' }
const VERSION = 1

function frontendUrl(path: string): string {
  return `${frontendBaseUrl().replace(/\/+$/, '')}${path}`
}

function advancedSettings() {
  return {
    allow_register: true,
    default_role: 'authenticated',
    unique_email: true,
    email_confirmation: true,
    email_confirmation_redirection: frontendUrl('/account/confirmed'),
    email_reset_password: frontendUrl('/account/reset-password'),
  }
}

// An empty `from` makes users-permissions fall back to the email provider's
// `defaultFrom` (EMAIL_FROM), so the sender is set per environment.
const FROM = { name: '', email: '' }

/** Name used in the emails when the site settings have none. */
const FALLBACK_SITE_NAME = 'Micelio'

/**
 * HTML-escapes the site name. users-permissions renders the templates with
 * lodash `template`, so escaping `<` also keeps a name like `<%= … %>` from
 * being evaluated.
 */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

interface EmailTemplateText {
  object: string
  message: string
}

type EmailTemplateTexts = Record<'email_confirmation' | 'reset_password', EmailTemplateText>

/** Sign-up confirmation and password reset emails, in English or Spanish. */
export function accountEmailTemplates(siteName: string, language: string): EmailTemplateTexts {
  const site = escapeHtml(siteName)
  if (language === 'es') {
    return {
      email_confirmation: {
        object: `Confirma tu correo en ${site}`,
        message: `<p>Hola,</p>

<p>Gracias por crear tu cuenta en ${site}. Confirma tu correo con este enlace:</p>

<p><a href="<%= URL %>?confirmation=<%= CODE %>">Confirmar mi correo</a></p>

<p>Si no creaste una cuenta, ignora este mensaje.</p>`,
      },
      reset_password: {
        object: `Restablece tu contraseña de ${site}`,
        message: `<p>Hola,</p>

<p>Recibimos una solicitud para restablecer la contraseña de tu cuenta en ${site}. Elige una nueva con este enlace:</p>

<p><a href="<%= URL %>?code=<%= TOKEN %>">Restablecer mi contraseña</a></p>

<p>Si no lo pediste, ignora este mensaje: tu contraseña no cambia.</p>`,
      },
    }
  }
  return {
    email_confirmation: {
      object: `Confirm your email for ${site}`,
      message: `<p>Hi,</p>

<p>Thanks for creating your account on ${site}. Confirm your email with this link:</p>

<p><a href="<%= URL %>?confirmation=<%= CODE %>">Confirm my email</a></p>

<p>If you didn't create an account, ignore this message.</p>`,
    },
    reset_password: {
      object: `Reset your ${site} password`,
      message: `<p>Hi,</p>

<p>We received a request to reset the password of your account on ${site}. Choose a new one with this link:</p>

<p><a href="<%= URL %>?code=<%= TOKEN %>">Reset my password</a></p>

<p>If you didn't ask for it, ignore this message: your password stays the same.</p>`,
    },
  }
}

/**
 * The site's name and language for the emails: the default site in its
 * `defaultLocale` (set before this migration runs), else neutral values.
 */
async function siteIdentity(strapi: Core.Strapi): Promise<{ name: string; language: string }> {
  const sites = strapi.documents(SITE_UID)
  const filters = { isDefault: true }
  const any = await sites.findFirst({ filters })
  const language = any?.defaultLocale ?? 'en'
  const localized = await sites.findFirst({ filters, locale: language })
  return { name: localized?.name || any?.name || FALLBACK_SITE_NAME, language }
}

// `<%= %>` writes its value unescaped, and the username is chosen by whoever
// signs up, so the earlier default greeting let them put HTML in the email.
const USERNAME_PLACEHOLDER = /\s*<%=\s*USER\.username\s*%>/g

/**
 * Removes the unescaped username placeholder from the stored email templates,
 * including the ones written by earlier versions of this migration. Runs on
 * every boot and changes nothing once the placeholder is gone.
 */
async function removeUsernameFromTemplates(strapi: Core.Strapi): Promise<void> {
  const pluginStore = strapi.store({ type: 'plugin', name: 'users-permissions' })
  const email: unknown = await pluginStore.get({ key: 'email' })
  if (!email || typeof email !== 'object') return
  let changed = false
  const templates: unknown[] = Object.values(email)
  for (const template of templates) {
    if (!isRecord(template) || !isRecord(template.options)) continue
    const { message } = template.options
    if (typeof message !== 'string') continue
    const cleaned = message.replace(USERNAME_PLACEHOLDER, '')
    if (cleaned === message) continue
    template.options.message = cleaned
    changed = true
  }
  if (!changed) return
  await pluginStore.set({ key: 'email', value: email })
  strapi.log.info('Removed the unescaped username placeholder from the stored email templates.')
}

/** `settingsApplied`: the settings were written in this run; `permissionsGranted`: permissions created in this run. */
export type AccountSettingsReport = { settingsApplied: boolean; permissionsGranted: number }

/**
 * Account settings for issue #52.
 *
 * - Once (tracked by a store marker): turns on sign-up with email confirmation,
 *   points the confirmation and reset links at the frontend (`FRONTEND_URL`)
 *   and writes the email templates with the site's name, in the language of
 *   the site settings' `defaultLocale` (English or Spanish). Later boots
 *   leave them alone, so what an admin changes in the panel sticks; an
 *   instance where they were already applied (BogDev's, in Spanish) keeps
 *   its templates.
 * - Every boot (idempotent): removes the unescaped username placeholder from
 *   the stored email templates, and grants `DELETE /api/users/me` to the
 *   Public, Authenticated and Editor roles. Runs after `seedSiteSettings` and
 *   `ensureEditorRole`.
 */
export async function applyAccountSettings(strapi: Core.Strapi): Promise<AccountSettingsReport> {
  const applied: unknown = await strapi.store.get(MARKER)
  // `Number` converts a stored value as the comparison with a number did.
  const version = isRecord(applied) ? applied.version : undefined
  const settingsApplied = !applied || Number(version ?? 0) < VERSION

  if (settingsApplied) {
    const pluginStore = strapi.store({ type: 'plugin', name: 'users-permissions' })

    const advanced: unknown = await pluginStore.get({ key: 'advanced' })
    await pluginStore.set({
      key: 'advanced',
      value: { ...(typeof advanced === 'object' ? advanced : {}), ...advancedSettings() },
    })

    // users-permissions creates the templates in its own bootstrap, before ours.
    const email: unknown = await pluginStore.get({ key: 'email' })
    if (isRecord(email)) {
      const site = await siteIdentity(strapi)
      const templates = accountEmailTemplates(site.name, site.language)
      for (const [name, template] of Object.entries(templates)) {
        const current = email[name]
        if (!isRecord(current)) continue
        const options = typeof current.options === 'object' ? current.options : {}
        current.options = { ...options, ...template, from: FROM }
      }
      await pluginStore.set({ key: 'email', value: email })
    }

    await strapi.store.set({ ...MARKER, value: { version: VERSION } })
  }

  await removeUsernameFromTemplates(strapi)

  let permissionsGranted = 0
  for (const type of DELETE_ME_ROLES) {
    const role: unknown = await strapi.db.query(ROLE_UID).findOne({ where: { type } })
    if (!role) continue
    const roleId = memberOf(role, 'id', ROLE_UID)
    const granted = await strapi.db
      .query(PERMISSION_UID)
      .count({ where: { role: roleId, action: DELETE_ME_ACTION } })
    if (granted > 0) continue
    await strapi.db.query(PERMISSION_UID).create({
      data: { action: DELETE_ME_ACTION, role: roleId },
    })
    permissionsGranted += 1
  }

  return { settingsApplied, permissionsGranted }
}
