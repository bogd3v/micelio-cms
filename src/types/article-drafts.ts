/**
 * `never-published`: the document has no published version in this locale.
 * `modified`: it is published, but the draft was edited after publishing
 * (the admin's "Modified" status).
 */
type DraftState = 'never-published' | 'modified'

/** One pending draft, per document and locale, from `GET /api/articles/drafts`. */
export interface DraftSummary {
  documentId: string
  title: string | null | undefined
  slug: string | null | undefined
  locale: string | null | undefined
  /** Last edit of the draft, an ISO date; the Document Service types it as a `Date` too. */
  updatedAt: Date | string | null | undefined
  /** When the published version was published; null if it never was. */
  publishedAt: Date | string | null
  state: DraftState
  category: { name: string | null | undefined; slug: string | null | undefined } | null
  author: { name: string | null | undefined } | null
}
