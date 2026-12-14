/**
 * The check on `shared.badge` that its schema cannot express: an `icon` of the
 * catalogue or a `customIcon` (a brand's own mark), never both (ADR-0021 of
 * micelio, section 7).
 */

import { REUSABLE_BLOCK_UID } from '@micelio/strapi-plugin-core/strapi-server'
import type { Core, UID } from '@strapi/strapi'
import { errors } from '@strapi/utils'
import { PAGE_UID } from '../constants/uids'

/** The block whose items carry `badges`. */
const FEATURE_GRID = 'section.feature-grid'
/** A dynamic zone that may hold it. */
type Zone = 'sections' | 'blocks'
/** The dynamic zone that may hold it, by content type. */
const ZONES: Record<string, Zone> = { [PAGE_UID]: 'sections', [REUSABLE_BLOCK_UID]: 'blocks' }
/** The actions that write `data`; `clone` takes it too (the Content Manager's duplicate). */
const WRITE_ACTIONS: ReadonlySet<string> = new Set(['create', 'update', 'clone'])

interface Badge {
  icon?: string | null
  customIcon?: { id: number } | null
}

interface Block {
  __component: string
  items?: { badges?: Badge[] }[]
}

/** The blocks of every stored draft of a document, with the badges of its feature grids. */
async function storedBlocks(
  strapi: Core.Strapi,
  uid: string,
  zone: Zone,
  documentId: string
): Promise<Block[][]> {
  const attributes = strapi.contentType(uid as UID.ContentType).attributes as unknown as Record<
    Zone,
    { components: string[] }
  >
  const badges = { populate: { customIcon: { select: ['id'] } } }
  const grid = { populate: { items: { populate: { badges } } } }
  // Every component is named, so a block keeps its position in the zone.
  const on = Object.fromEntries(
    attributes[zone].components.map((name) => [name, name === FEATURE_GRID ? grid : {}])
  )
  const drafts = (await strapi.db.query(uid).findMany({
    where: { documentId, publishedAt: null },
    populate: { [zone]: { on } },
  })) as Record<string, Block[] | undefined>[]
  return drafts.map((draft) => draft[zone] ?? [])
}

/** Throws a ValidationError when a stored draft has a badge with both icons. */
async function assertBadgeIconsExclusive(
  strapi: Core.Strapi,
  uid: string,
  zone: Zone,
  documentId: string
): Promise<void> {
  for (const blocks of await storedBlocks(strapi, uid, zone, documentId)) {
    for (const [blockIndex, { items }] of blocks.entries()) {
      for (const [itemIndex, { badges }] of (items ?? []).entries()) {
        const badgeIndex = (badges ?? []).findIndex(({ icon, customIcon }) => icon && customIcon)
        if (badgeIndex === -1) continue
        const path = [zone, blockIndex, 'items', itemIndex, 'badges', badgeIndex]
        const field = [...path, 'customIcon'].map(String)
        const message = `A badge takes an icon or a custom icon, not both (${field.join('.')})`
        throw new errors.ValidationError(message, {
          errors: [{ path: field, message, name: 'ValidationError' }],
        })
      }
    }
  }
}

/**
 * Registers the Document Service middleware that refuses a save of a page or of
 * a reusable block that leaves a badge with both an `icon` and a `customIcon`,
 * drafts included.
 *
 * @remarks
 * It reads what Strapi stored instead of the data it was sent: a media value has
 * many forms (by id or documentId, alone, in a list, under `set`, `connect` or
 * `disconnect`), an update keeps what it omits, a create ignores `connect`, and
 * a clone merges the data into the source's blocks. The save and the check share
 * a transaction, so a refused save stores nothing, and Strapi emits its entry
 * events only after the commit.
 */
export function refuseBadgesWithBothIcons(strapi: Core.Strapi): void {
  strapi.documents.use(async (context, next) => {
    const { data } = context.params as { data?: Record<string, unknown> }
    const zone = ZONES[context.uid]
    if (!WRITE_ACTIONS.has(context.action) || !zone || data?.[zone] === undefined) return next()
    return strapi.db.transaction(async () => {
      const result = await next()
      // `null` when the document of an update does not exist.
      const saved = result as { documentId: string } | null
      if (saved) await assertBadgeIconsExclusive(strapi, context.uid, zone, saved.documentId)
      return result
    })
  })
}
