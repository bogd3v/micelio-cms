/**
 * The check on `shared.badge` that its schema cannot express: an `icon` of the
 * catalogue or a `customIcon` (a brand's own mark), never both (ADR-0021 of
 * micelio, section 7).
 */

import { REUSABLE_BLOCK_UID } from '@micelio/strapi-plugin-core/strapi-server'
import type { Core, UID } from '@strapi/strapi'
import { errors } from '@strapi/utils'
import { PAGE_UID } from '../constants/uids'
import { listOf, optionalMember, propertyOf } from './shape'

/** The block whose items carry `badges`. */
const FEATURE_GRID = 'section.feature-grid'
/** A dynamic zone that may hold it. */
type Zone = 'sections' | 'blocks'
/** The dynamic zone that may hold it, by content type. */
const ZONES: Record<string, Zone> = { [PAGE_UID]: 'sections', [REUSABLE_BLOCK_UID]: 'blocks' }
/** The actions that write `data`; `clone` takes it too (the Content Manager's duplicate). */
const WRITE_ACTIONS: ReadonlySet<string> = new Set(['create', 'update', 'clone'])

/** The blocks of every stored draft of a document, with the badges of its feature grids. */
async function storedBlocks(
  strapi: Core.Strapi,
  uid: UID.ContentType,
  zone: Zone,
  documentId: unknown
): Promise<unknown[]> {
  const zoneAttribute = optionalMember(strapi.contentType(uid).attributes, zone)
  const components = listOf(propertyOf(zoneAttribute, 'components', uid), uid)
  const badges = { populate: { customIcon: { select: ['id'] } } }
  const grid = { populate: { items: { populate: { badges } } } }
  // Every component is named, so a block keeps its position in the zone.
  const on = Object.fromEntries(
    components.map((name) => [String(name), name === FEATURE_GRID ? grid : {}])
  )
  const drafts: unknown[] = await strapi.db.query(uid).findMany({
    where: { documentId, publishedAt: null },
    populate: { [zone]: { on } },
  })
  return drafts.map((draft) => propertyOf(draft, zone, uid) ?? [])
}

/** Throws a ValidationError when a stored draft has a badge with both icons. */
async function assertBadgeIconsExclusive(
  strapi: Core.Strapi,
  uid: UID.ContentType,
  zone: Zone,
  documentId: unknown
): Promise<void> {
  for (const blocks of await storedBlocks(strapi, uid, zone, documentId)) {
    for (const [blockIndex, block] of listOf(blocks, uid).entries()) {
      const items = listOf(propertyOf(block, 'items', uid) ?? [], uid)
      for (const [itemIndex, item] of items.entries()) {
        const badges = listOf(propertyOf(item, 'badges', uid) ?? [], uid)
        const badgeIndex = badges.findIndex(
          (badge) => propertyOf(badge, 'icon', uid) && propertyOf(badge, 'customIcon', uid)
        )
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
    const data = optionalMember(context.params, 'data')
    const zone = ZONES[context.uid]
    if (!WRITE_ACTIONS.has(context.action) || !zone || optionalMember(data, zone) === undefined) {
      return next()
    }
    return strapi.db.transaction(async () => {
      const result = await next()
      // `null` when the document of an update does not exist.
      if (result) {
        const documentId = optionalMember(result, 'documentId')
        await assertBadgeIconsExclusive(strapi, context.uid, zone, documentId)
      }
      return result
    })
  })
}
