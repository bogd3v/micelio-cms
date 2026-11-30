/**
 * Checks for `shared.image-credit`, wherever a document carries one: the
 * article's `coverCredit`, a `shared.media` block's `credit`, and the `credit`
 * of each item of a `shared.slider` or a `section.gallery`, in the `blocks` of
 * an article or the About page and in the `sections` of a page.
 */

import { errors } from '@strapi/utils'
import type { BodyBlock, ImageCredit } from '../types/blocks'

/** Licenses whose terms require naming the author and linking the work. */
export const ATTRIBUTION_LICENSES = ['cc-by-4.0', 'cc-by-sa-4.0', 'cc-by-nc-4.0']

const URL_FIELDS = ['authorUrl', 'sourceUrl', 'licenseUrl'] as const
const URL_PATTERN = /^https?:\/\/\S+$/

/** Components of a zone whose `items` each carry a `credit`. */
const COMPONENTS_WITH_ITEMS = ['shared.slider', 'section.gallery']

/** Dynamic zones whose blocks may carry a credit: an article's and the About page's, a page's. */
const ZONES = ['blocks', 'sections'] as const

/** Every credit in a document's data, with its path for error messages. */
function creditsOf(data: Record<string, unknown>): [string[], ImageCredit][] {
  const found: [string[], ImageCredit][] = []
  if (data.coverCredit) found.push([['coverCredit'], data.coverCredit as ImageCredit])

  for (const zone of ZONES) {
    const blocks = Array.isArray(data[zone]) ? (data[zone] as BodyBlock[]) : []
    blocks.forEach((block, index) => {
      if (block?.__component === 'shared.media' && block.credit) {
        found.push([[zone, String(index), 'credit'], block.credit])
      }
      if (COMPONENTS_WITH_ITEMS.includes(block?.__component ?? '') && Array.isArray(block.items)) {
        block.items.forEach((item, itemIndex) => {
          if (item?.credit) {
            found.push([[zone, String(index), 'items', String(itemIndex), 'credit'], item.credit])
          }
        })
      }
    })
  }
  return found
}

/**
 * Throws a ValidationError when a credit has a malformed URL, or uses a
 * license that requires attribution without an author and a link to the
 * original work. The URL formats repeat the component's `regex`, which
 * Strapi only enforces on publish.
 */
export function assertImageCreditsValid(data: Record<string, unknown>): void {
  for (const [path, credit] of creditsOf(data)) {
    for (const field of URL_FIELDS) {
      const value = credit[field]
      if (value && !URL_PATTERN.test(value)) {
        const message = `Image credit ${field} "${value}" must be an http(s) URL (${path.join('.')})`
        throw new errors.ValidationError(message, {
          errors: [{ path: [...path, field], message, name: 'ValidationError' }],
        })
      }
    }

    if (credit.license && ATTRIBUTION_LICENSES.includes(credit.license)) {
      for (const field of ['author', 'sourceUrl'] as const) {
        if (credit[field]?.trim()) continue
        const message = `Image credit under ${credit.license} needs ${field} (${path.join('.')})`
        throw new errors.ValidationError(message, {
          errors: [{ path: [...path, field], message, name: 'ValidationError' }],
        })
      }
    }
  }
}
