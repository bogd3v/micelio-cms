import type { Core } from '@strapi/strapi'
import { SITE_UID } from '@micelio/strapi-plugin-core/strapi-server'
import { checkArticleCitations } from './api/article/utils/check-citations'
import { blocksToPlainText } from './api/article/utils/plain-text'
import { backfillArticlePlainText } from './migrations/article-plain-text'
import { backfillCommentLocale } from './migrations/comment-locale'
import { consolidateCategories, hasChanges } from './migrations/consolidate-categories'
import { grantPublicTagPermissions } from './migrations/public-tag-permissions'
import { revokeSubscriberPermissions } from './migrations/subscriber-permissions'
import { hashSubscriberTokens } from './migrations/hash-subscriber-tokens'
import { ensureEditorRole } from './migrations/editor-role'
import { applyAccountSettings } from './migrations/account-settings'
import { migrateSliderItems } from './migrations/slider-items'
import { migrateGallerySlider } from './migrations/gallery-slider'
import { migrateHeroBackground } from './migrations/hero-background'
import { fillBlockIds } from './migrations/block-ids'
import { migrateRichTextToProse } from './migrations/prose'
import { reportNewsletterConsent } from './migrations/newsletter-consent'
import { revokeSiteSettingPermissions, seedSiteSettings } from './migrations/site-settings'
import { restrictThemeToSuperAdmin } from './migrations/theme-permissions'
import { restrictThemeWrites } from './utils/theme-access'
import { ensureAuthorLocales } from './migrations/author-locales'
import { assignPagesToDefaultSite } from './migrations/page-site'
import { grantEditorsPageSite } from './migrations/admin-page-site'
import { grantEditorsPageSettings } from './migrations/admin-page-settings'
import { seedDemoContent } from './migrations/demo-seed'
import { ensureDefaultSiteUrl } from './migrations/default-site-url'
import { migrateFediverseHeader } from './migrations/fediverse-header'
import { copySiteSettingsToSite } from './migrations/site-settings-to-site'
import { ensureBuildToken, ensureFrontendToken } from './migrations/api-tokens'
import { revokePagePermissions } from './migrations/page-permissions'
import { ensureRateLimitTable } from './migrations/rate-limit-table'
import { hashUserTokens } from './migrations/hash-user-tokens'
import { ABOUT_UID, ARTICLE_STAT_UID, ARTICLE_UID, PAGE_UID } from './constants/uids'
import { isUmamiConfigured } from './api/article-stat/utils/umami-client'
import type { UmamiConfig } from './types/article-stat'
import { refuseBadgesWithBothIcons } from './utils/badge-icons'
import { assertImageCreditsValid } from './utils/image-credit'
import { assertAccentOverridesValid } from './utils/site-theme'
import { assertSecurityContactValid } from './utils/site-security-contact'
import { assertTimezoneValid } from './utils/site-timezone'
import { createAuthorsForLocale, registerAuthorLocalesMiddleware } from './utils/author-locales'
import { assertPageSectionsValid } from './utils/page-sections'
import { defaultGalleryItems } from './utils/gallery-items'
import { refuseRetiredGallery } from './utils/retired-gallery'
import { registerRebuildHook } from './utils/rebuild-hook'
import { registerThemePickerRoute } from './utils/theme-picker-route'
import { THEME_PICKER_FIELD } from './constants/theme-registry'
import { applyThemeRulesToSite } from './utils/site-theme-component'
import { restrictDraftsToEditors } from './utils/drafts-access'
import { assertFrontendUrlConfigured } from './utils/frontend-url'
import { assertSecretsConfigured } from './utils/secrets'
import { callMethod, isRecord } from './utils/shape'
import { assertUpstreamsUseTls } from './utils/plain-http'
import { installForwardedTrust } from './utils/forwarded-trust'
import { parseRetentionDays, scheduleUnconfirmedPurge } from './utils/unconfirmed-purge'
import { warnLocalUploadsInProduction } from './utils/upload-provider'
import {
  destroyRateLimit,
  getClientIpSettings,
  registerRateLimit,
} from './utils/rate-limit/runtime'

/** Unsubscribes the rebuild hook; set while it is registered. */
let stopRebuildHook: (() => void) | null = null
/** Unsubscribes the author-locale lifecycle; set while it is registered. */
let stopAuthorLocales: (() => void) | null = null

export default {
  /** Before init: Document Service middlewares and extra admin routes. */
  register({ strapi }: { strapi: Core.Strapi }): void {
    // Links in emails, analytics paths and the site settings' URL point to the
    // frontend; in production there is no default to fall back on.
    assertFrontendUrlConfigured()
    // Keys and salts copied from an example file are public.
    assertSecretsConfigured()
    // Umami and the rebuild hook receive a credential: no plain http to a public host.
    assertUpstreamsUseTls()
    // A bad retention would silently keep or purge personal data: stop the boot.
    parseRetentionDays(process.env.UNCONFIRMED_RETENTION_DAYS)
    // Production should not serve uploads from the admin origin (local provider).
    warnLocalUploadsInProduction(strapi)
    if (process.env.SMTP_HOST && !process.env.EMAIL_FROM) {
      strapi.log.warn(
        "[email] EMAIL_FROM is not set: emails go out from no-reply@ the frontend's host"
      )
    }

    // Client IP, rate limits and the fediverse inbox guard (global:: middlewares
    // in config/middlewares.ts); a no-op with RATE_LIMIT_ENABLED=false.
    registerRateLimit(strapi)
    // ctx.protocol and ctx.host follow the forwarded headers only from trusted peers.
    const clientIp = getClientIpSettings(strapi)
    if (clientIp) installForwardedTrust(strapi.server.app, clientIp)

    // Rejects citations without a reference, and keeps the article's
    // searchable plain text in step with its body.
    strapi.documents.use(async (context, next) => {
      if (
        context.uid === ARTICLE_UID &&
        (context.action === 'create' || context.action === 'update')
      ) {
        const params = context.params as {
          documentId?: string
          locale?: string
          data?: Record<string, unknown>
        }
        await checkArticleCitations(strapi, params)
        const data = params.data
        if (data && 'blocks' in data) data.plainText = blocksToPlainText(data.blocks)
      }
      return next()
    })

    // Rejects image credits that break their license's attribution terms: an article's and the
    // About page's blocks, and a page's sections (the items of a gallery).
    strapi.documents.use(async (context, next) => {
      if (
        (context.uid === ARTICLE_UID || context.uid === ABOUT_UID || context.uid === PAGE_UID) &&
        (context.action === 'create' || context.action === 'update')
      ) {
        const data = (context.params as { data?: Record<string, unknown> }).data
        if (data) assertImageCreditsValid(data)
      }
      return next()
    })

    // Rejects the retired `shared.slider`, and a gallery with `images`, in an article, the About
    // page and a reusable block; a page's are in assertPageSectionsValid, next.
    refuseRetiredGallery(strapi)
    // A draft gallery may be created without its required `items` (a page made from a template).
    defaultGalleryItems(strapi)

    // Rejects a post list with both a category and a tag, a scene whose
    // model is not a glTF file, and the retired components and fields.
    strapi.documents.use(async (context, next) => {
      if (
        context.uid === PAGE_UID &&
        (context.action === 'create' || context.action === 'update' || context.action === 'clone')
      ) {
        const data = (context.params as { data?: Record<string, unknown> }).data
        if (data) await assertPageSectionsValid(strapi, data)
      }
      return next()
    })

    // Rejects a badge with both an icon and a custom icon, in a page, a reusable block and the
    // About page.
    refuseBadgesWithBothIcons(strapi)

    // Rejects incomplete accent overrides, two overrides for one mode, an unknown timezone
    // and a malformed security contact.
    strapi.documents.use(async (context, next) => {
      if (
        context.uid === SITE_UID &&
        (context.action === 'create' || context.action === 'update')
      ) {
        const data = (context.params as { data?: Record<string, unknown> }).data
        if (data) {
          assertAccentOverridesValid(data)
          assertTimezoneValid(data)
          assertSecurityContactValid(data)
        }
      }
      return next()
    })

    // Only the Super Admin, or a role with the themes permission, changes the theme, whatever the
    // stored field permissions say (#97, #579).
    restrictThemeWrites(strapi)

    // The input of the site's theme.themeId lists the registry's themes (src/admin/components/ThemePicker.tsx).
    strapi.customFields.register({ name: THEME_PICKER_FIELD, type: 'string' })
    applyThemeRulesToSite(strapi)
    registerThemePickerRoute(strapi)

    // Every author exists in every locale, so articles can link to it in theirs.
    registerAuthorLocalesMiddleware(strapi)

    // Only editors may read drafts through the content API (?status=draft).
    restrictDraftsToEditors(strapi)

    // Admin API route (admin session required) for the visitors widget on the
    // admin homepage (src/admin). Routes under src/api are always registered as
    // content API, so this one is added here.
    strapi.server.routes({
      type: 'admin',
      prefix: '/article-stats',
      routes: [
        {
          method: 'GET',
          path: '/summary',
          handler: `${ARTICLE_STAT_UID}.summary`,
          config: { policies: ['admin::isAuthenticatedAdmin'] },
          info: { apiName: 'article-stat', type: 'admin' },
        },
      ],
    })
  },

  /**
   * On every boot, before listening: idempotent data migrations
   * (src/migrations), then the Umami cron. Order matters where noted.
   */
  async bootstrap({ strapi }: { strapi: Core.Strapi }): Promise<void> {
    // First: nothing below may touch an author or an article before they match.
    const authorLocales = await ensureAuthorLocales(strapi)
    if (authorLocales.created > 0 || authorLocales.relinked > 0) {
      strapi.log.info(`[authors] ${JSON.stringify(authorLocales)}`)
    }

    // Before anything reads pages through the content API, which serves only the rows of a site.
    const pageSites = await assignPagesToDefaultSite(strapi)
    if (pageSites > 0) strapi.log.info(`[pages] gave ${pageSites} rows the default site`)

    // A locale added later gets a localization of every author.
    stopAuthorLocales?.()
    stopAuthorLocales = strapi.db.lifecycles.subscribe({
      models: ['plugin::i18n.locale'],
      async afterCreate(event) {
        const result: unknown = event.result
        const code = isRecord(result) ? result.code : undefined
        if (typeof code !== 'string' || code === '') return
        const created = await createAuthorsForLocale(strapi, code)
        if (created > 0) strapi.log.info(`[authors] created ${created} localizations in ${code}`)
      },
    })

    const report = await consolidateCategories(strapi)
    if (hasChanges(report)) {
      strapi.log.info(`[categories] consolidated: ${JSON.stringify(report)}`)
    }
    if (report.untouched.length > 0) {
      strapi.log.warn(`[categories] not part of the redesign: ${report.untouched.join(', ')}`)
    }

    const filled = await backfillArticlePlainText(strapi)
    if (filled > 0) strapi.log.info(`[articles] filled the plain text of ${filled} rows`)

    const sliders = await migrateSliderItems(strapi)
    if (sliders > 0) strapi.log.info(`[sliders] copied files into items for ${sliders} sliders`)

    // After the sliders' `files` are in their `items`, and before the block ids, which the new
    // galleries and items that have none get next.
    const galleries = await migrateGallerySlider(strapi)
    if (galleries.galleries > 0 || galleries.emptied > 0 || galleries.sliders > 0) {
      strapi.log.info(
        `[gallery] moved the images of ${galleries.galleries} galleries into items, emptied the images of ${galleries.emptied} that already had items, and turned ${galleries.sliders} sliders into galleries`
      )
    }

    const heroes = await migrateHeroBackground(strapi)
    if (heroes > 0) {
      strapi.log.info(`[hero] moved the media of ${heroes} full-bleed heroes to their background`)
    }

    // Before the block ids: a migrated entry keeps its blockId, and one that had none gets it next.
    const prose = await migrateRichTextToProse(strapi)
    if (prose.migrated > 0) {
      strapi.log.info(`[prose] turned ${prose.migrated} section.rich-text entries into prose`)
    }

    const blockIds = await fillBlockIds(strapi)
    if (blockIds > 0) strapi.log.info(`[blocks] filled ${blockIds} block and item ids`)

    await reportNewsletterConsent(strapi)

    const localized = await backfillCommentLocale(strapi)
    if (localized > 0) strapi.log.info(`[comments] set the locale of ${localized} comments`)

    const tagPermissions = await grantPublicTagPermissions(strapi)
    if (tagPermissions > 0) {
      strapi.log.info(`[tags] granted ${tagPermissions} public read permissions`)
    }

    const subscriberPermissions = await revokeSubscriberPermissions(strapi)
    if (subscriberPermissions > 0) {
      strapi.log.info(`[subscribers] revoked ${subscriberPermissions} role permissions`)
    }

    const subscriberTokens = await hashSubscriberTokens(strapi)
    if (subscriberTokens > 0) strapi.log.info(`[subscribers] hashed ${subscriberTokens} tokens`)

    const siteLocales = await seedSiteSettings(strapi)
    if (siteLocales.length > 0) {
      strapi.log.info(
        `[sites] gave the default site a neutral description in ${siteLocales.join(', ')}`
      )
    }
    // After the default site exists (the core creates it): the demo replaces its neutral values.
    const demo = await seedDemoContent(strapi)
    if (demo !== 'disabled' && demo !== 'already-applied') {
      strapi.log.info(`[demo] ${demo}`)
    }
    // After the site settings and the demo: it reads their URL for the core's default site.
    const siteUrl = await ensureDefaultSiteUrl(strapi)
    if (siteUrl) strapi.log.info(`[sites] set the url of the default site to ${siteUrl}`)

    // After the url: it keeps the origin the step above stored. The single type is only read.
    const siteCopy = await copySiteSettingsToSite(strapi)
    if (siteCopy && siteCopy.written.length > 0) {
      strapi.log.info(
        `[sites] copied the site settings into the default site: ${siteCopy.written.join(', ')}`
      )
    }
    // After the copy: the header moves into the `fediverse` component of the default site.
    const fediverseHeader = await migrateFediverseHeader(strapi)
    if (fediverseHeader > 0)
      strapi.log.info('[fediverse] copied global.fediverseHeader into the default site')

    for (const [name, ensure] of [
      ['frontend', ensureFrontendToken],
      ['build', ensureBuildToken],
    ] as const) {
      const report = await ensure(strapi)
      if (report === 'created' || report === 'updated') {
        strapi.log.info(`[api-tokens] ${report} the ${name} API token`)
      }
    }

    const pagePermissions = await revokePagePermissions(strapi)
    if (pagePermissions > 0) {
      strapi.log.info(`[pages] revoked ${pagePermissions} role permissions`)
    }

    // The single type is hidden and has only the alias route: no role keeps a permission on it.
    const siteSettingPermissions = await revokeSiteSettingPermissions(strapi)
    if (siteSettingPermissions > 0) {
      strapi.log.info(`[site-settings] revoked ${siteSettingPermissions} role permissions`)
    }

    // Only the Super Admin keeps the theme fields of the site (ADR 0009); a role with the themes
    // permission uses the Themes page. After Strapi has created its admin roles.
    const themePermissions = await restrictThemeToSuperAdmin(strapi)
    if (themePermissions > 0) {
      strapi.log.info(`[roles] took the theme out of ${themePermissions} admin role permissions`)
    }

    const editor = await ensureEditorRole(strapi)
    if (editor.roleCreated || editor.permissionsGranted > 0) {
      strapi.log.info(`[roles] editor: ${JSON.stringify(editor)}`)
    }

    // The admin roles Editor and Author pick the site of the pages they create.
    const adminSites = await grantEditorsPageSite(strapi)
    if (adminSites > 0)
      strapi.log.info(`[roles] gave the admin roles ${adminSites} site permissions`)

    // On an upgraded instance the same roles save the page settings of `withPageSettings` (#517).
    const adminPageSettings = await grantEditorsPageSettings(strapi)
    if (adminPageSettings > 0)
      strapi.log.info(
        `[roles] gave the admin roles the page settings in ${adminPageSettings} page permissions`
      )

    // After the Editor role exists: it also gets DELETE /api/users/me.
    const accounts = await applyAccountSettings(strapi)
    if (accounts.settingsApplied || accounts.permissionsGranted > 0) {
      strapi.log.info(`[accounts] ${JSON.stringify(accounts)}`)
    }

    if (await ensureRateLimitTable(strapi)) {
      strapi.log.info('[rate-limit] created the table of the database store')
    }

    const hashedTokens = await hashUserTokens(strapi)
    if (hashedTokens > 0) strapi.log.info(`[accounts] hashed ${hashedTokens} reader tokens`)

    scheduleUmamiSync(strapi)
    // Daily only, not at boot: a deploy never deletes data before the operator can look.
    scheduleUnconfirmedPurge(strapi, parseRetentionDays(process.env.UNCONFIRMED_RETENTION_DAYS))

    // Static and landing sites rebuild when published content changes.
    stopRebuildHook = registerRebuildHook(strapi)
  },

  async destroy({ strapi }: { strapi: Core.Strapi }): Promise<void> {
    await destroyRateLimit(strapi)
    stopRebuildHook?.()
    stopAuthorLocales?.()
    stopAuthorLocales = null
    stopRebuildHook = null
  },
}

/**
 * Syncs article visitors from Umami every `UMAMI_SYNC_CRON` and once right
 * after boot, so a deploy doesn't leave the most read list empty for an hour.
 * A failure only logs: the previous counts stay until the next run.
 */
function scheduleUmamiSync(strapi: Core.Strapi) {
  const config = strapi.config.get<UmamiConfig>('umami')
  if (!strapi.config.get<boolean>('server.cron.enabled') || !isUmamiConfigured(config)) return

  const run = async () => {
    try {
      const report = await callMethod(strapi.service(ARTICLE_STAT_UID), 'sync', ARTICLE_STAT_UID)
      strapi.log.info(`[umami] synced article visitors: ${JSON.stringify(report)}`)
    } catch (error) {
      strapi.log.warn(`[umami] sync failed, keeping the previous counts: ${String(error)}`)
    }
  }
  strapi.cron.add({ umamiSync: { task: run, options: { rule: config.syncCron } } })
  void run()
}
