/** Contracts of the article-stat service (visitors synced from Umami). */

/** `config/umami.ts`: connection to the Umami instance; the sync is off while `url` is empty. */
export interface UmamiConfig {
  url: string
  websiteId: string
  apiKey: string
  syncCron: string
  publicUrl: string
}

/** `30d`: visitors of the last 30 days; `all`: since Umami started counting. */
export type PopularPeriod = '30d' | 'all'

/** Options of `popular`. */
export interface PopularOptions {
  locale?: string
  period?: PopularPeriod
  limit?: number
}

/** An article of the most-read list, with the fields a card needs. */
export interface PopularArticle {
  documentId: string
  slug: string | null | undefined
  title: string | null | undefined
  description: string | null | undefined
  /** An ISO date; the Document Service types it as a `Date` too. */
  publishedAt: Date | string | null | undefined
  locale: string | null | undefined
  category: { slug: string | null | undefined; name: string | null | undefined } | null
  /**
   * Unique visitors (distinct Umami sessions) of the article's path: the stored number, passed on
   * as the database layer answers it.
   */
  views: unknown
}

/** What one Umami sync wrote. */
export interface SyncReport {
  /** Published article translations whose counts were written. */
  articles: number
  /** Umami paths that point to one of them. */
  matchedPaths: number
  /** Umami paths that aren't an article (home, blog list, about…). */
  otherPaths: number
}

/** Visitors and page views of the whole site over one window. */
export interface WebsiteTotals {
  visitors: number
  pageviews: number
}

/** What the admin homepage widget shows. */
export interface StatsSummary {
  /** Whether Umami is configured at all. */
  configured: boolean
  /**
   * Most visited article translations of the last 30 days, every locale. The values are the stored
   * ones, passed on as the database layer answers them: strings and a number, `title` `null` when
   * the article has none.
   */
  top: {
    documentId: unknown
    locale: unknown
    title: unknown
    views30d: unknown
  }[]
  /** Whole site, read live from Umami; null when it isn't configured or fails. */
  totals: { last7d: WebsiteTotals; last30d: WebsiteTotals } | null
  /** The latest stored sync date, an ISO string; `null` when no row has one. */
  syncedAt: unknown
  /** Umami's dashboard for the website, when `UMAMI_PUBLIC_URL` is set. */
  dashboardUrl: string | null
}
