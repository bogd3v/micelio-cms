/**
 * Shapes of the JSON the suites read from responses. Supertest types every
 * body as `any`; these name the fields a test relies on, nothing more.
 */

/** A comment as strapi-plugin-comments returns it, with our fediverse fields. */
export interface ApiComment {
  id: number
  content: string
  blocked?: boolean
  approvalStatus?: string
  author?: Record<string, unknown> | null
  fediverseUri?: string | null
  fediverseActorHandle?: string | null
  children?: ApiComment[]
}

/** The body of a comments list: an array, or `{ data }` once the plugin wraps it. */
export type ApiCommentList = ApiComment[] | { data: ApiComment[] }

/** A document in a content API list (`data: [...]`). */
export interface ApiDocument {
  id: number
  documentId: string
  slug?: string | null
  title?: string | null
  locale?: string | null
}

/** The site settings single type (`GET /api/site-setting?populate=*`). */
export interface ApiSiteSetting {
  documentId: string
  updatedAt?: string
  publishedAt?: string | null
  locale: string
  name: string
  description: string | null
  tagline?: string | null
  timezone?: string | null
  addressLocality?: string | null
  url: string | null
  defaultLocale: string
  author: { name: string; url: string | null } | null
  logo: unknown
  favicon: unknown
  defaultOgImage: unknown
  socialLinks: { network: string; url: string }[]
  contactEmail: string | null
  securityContact?: string | null
  privacyJurisdiction?: 'colombia' | null
  privacyContactEmail: string | null
  privacyUpdatedAt: string | null
  supportHandle: string | null
  modules: Record<string, boolean>
  theme: ApiSiteTheme | null
  /** The fediverse profile; only in a response that populates it. */
  fediverse?: { username: string | null; summary: string | null; discoverable: boolean } | null
}

interface ApiSiteTheme {
  themeId: string | null
  themeVersion: string | null
  themeDigest: string | null
  defaultMode: string | null
  /** Only returned when populated explicitly (`populate[theme][populate]=*`). */
  accentOverrides?: { mode: string; color: string }[]
  displayFont: string | null
}
