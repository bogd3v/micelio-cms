/**
 * Checks for `shared.image-credit`, wherever a document carries one: the
 * article's `coverCredit`, a `shared.media` block's `credit`, and the `credit`
 * of each item of a `shared.slider` or a `section.gallery`, in the `blocks` of
 * an article or the About page and in the `sections` of a page.
 */

import { errors } from '@strapi/utils'
import { optionalMember, stringOf, textOf } from './shape'

/** Licenses whose terms require naming the author and linking the work. */
const ATTRIBUTION_LICENSES = ['cc-by-4.0', 'cc-by-sa-4.0', 'cc-by-nc-4.0']

const URL_FIELDS = ['authorUrl', 'sourceUrl', 'licenseUrl'] as const
const URL_PATTERN = /^https?:\/\/\S+$/

/** Components of a zone whose `items` each carry a `credit`. */
const COMPONENTS_WITH_ITEMS = ['shared.slider', 'section.gallery']

/** Dynamic zones whose blocks may carry a credit: an article's and the About page's, a page's. */
const ZONES = ['blocks', 'sections'] as const

/** Every credit in a document's data, with its path for error messages, as the data holds it. */
function creditsOf(data: Record<string, unknown>): [string[], unknown][] {
  const found: [string[], unknown][] = []
  if (data.coverCredit) found.push([['coverCredit'], data.coverCredit])

  for (const zone of ZONES) {
    const value = data[zone]
    const blocks: unknown[] = Array.isArray(value) ? value : []
    blocks.forEach((block, index) => {
      const component = optionalMember(block, '__component')
      const credit = optionalMember(block, 'credit')
      if (component === 'shared.media' && credit) {
        found.push([[zone, String(index), 'credit'], credit])
      }
      const items = optionalMember(block, 'items')
      if (COMPONENTS_WITH_ITEMS.some((name) => name === component) && Array.isArray(items)) {
        items.forEach((item: unknown, itemIndex) => {
          const itemCredit = optionalMember(item, 'credit')
          if (itemCredit) {
            found.push([[zone, String(index), 'items', String(itemIndex), 'credit'], itemCredit])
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
 *
 * @throws `TypeError` when the `author` or `sourceUrl` of such a credit is neither text nor empty.
 */
export function assertImageCreditsValid(data: Record<string, unknown>): void {
  for (const [path, credit] of creditsOf(data)) {
    for (const field of URL_FIELDS) {
      const value = optionalMember(credit, field)
      if (value && !URL_PATTERN.test(textOf(value))) {
        const message = `Image credit ${field} "${textOf(value)}" must be an http(s) URL (${path.join('.')})`
        throw new errors.ValidationError(message, {
          errors: [{ path: [...path, field], message, name: 'ValidationError' }],
        })
      }
    }

    const license = optionalMember(credit, 'license')
    if (license && ATTRIBUTION_LICENSES.some((name) => name === license)) {
      for (const field of ['author', 'sourceUrl'] as const) {
        const value = optionalMember(credit, field)
        // Text that is not blank names it; anything else but nothing is refused, as `?.trim()` did.
        if (value !== undefined && value !== null && stringOf(value, 'an image credit').trim()) {
          continue
        }
        const message = `Image credit under ${textOf(license)} needs ${field} (${path.join('.')})`
        throw new errors.ValidationError(message, {
          errors: [{ path: [...path, field], message, name: 'ValidationError' }],
        })
      }
    }
  }
}
