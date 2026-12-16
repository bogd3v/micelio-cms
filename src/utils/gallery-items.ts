/**
 * The default of a gallery's required `items`, which its schema cannot express: Strapi gives a
 * repeatable component no default when it is required, and refuses a create that omits it, a draft
 * included.
 */

import { REUSABLE_BLOCK_UID } from '@micelio/strapi-plugin-core/strapi-server'
import type { Core } from '@strapi/strapi'
import { ABOUT_UID, ARTICLE_UID, PAGE_UID } from '../constants/uids'
import { isRecord, optionalMember } from './shape'

const GALLERY = 'section.gallery'
/** The dynamic zone that may hold a gallery, by content type. */
const ZONES: Record<string, string> = {
  [ARTICLE_UID]: 'blocks',
  [ABOUT_UID]: 'blocks',
  [REUSABLE_BLOCK_UID]: 'blocks',
  [PAGE_UID]: 'sections',
}

/**
 * Registers the Document Service middleware that creates a gallery sent without `items` with an
 * empty list.
 *
 * @remarks
 * The core creates a page from a saved template with what the template kept, and a template keeps no
 * media: a gallery in a template saved before `items` existed has none. An update needs no default,
 * because there Strapi takes an absent field as unchanged.
 */
export function defaultGalleryItems(strapi: Core.Strapi): void {
  strapi.documents.use(async (context, next) => {
    const data = optionalMember(context.params, 'data')
    const zone = String(ZONES[context.uid])
    const blocks = context.action === 'create' ? optionalMember(data, zone) : undefined
    if (Array.isArray(blocks)) {
      for (const block of blocks) {
        if (isRecord(block) && block.__component === GALLERY && block.items === undefined) {
          block.items = []
        }
      }
    }
    return next()
  })
}
