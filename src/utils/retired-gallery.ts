/**
 * The retired shapes of a gallery (#446): the component `shared.slider`, merged into
 * `section.gallery` as its variant `slider`, and the field `images` of a gallery, replaced by
 * `items`. Both stay in the schemas for one release, empty and closed to writes: the boot migration
 * `src/migrations/gallery-slider.ts` moves what they stored.
 */

import { REUSABLE_BLOCK_UID } from '@micelio/strapi-plugin-core/strapi-server'
import type { Core } from '@strapi/strapi'
import { errors } from '@strapi/utils'
import { ABOUT_UID, ARTICLE_UID } from '../constants/uids'

const SLIDER = 'shared.slider'
const GALLERY = 'section.gallery'
/** The content types whose `blocks` may hold them; a page's `sections` are checked in `page-sections.ts`. */
const BLOCKS_UIDS: ReadonlySet<string> = new Set([ARTICLE_UID, ABOUT_UID, REUSABLE_BLOCK_UID])
/** The actions that write `data`; `clone` takes it too (the Content Manager's duplicate). */
const WRITE_ACTIONS: ReadonlySet<string> = new Set(['create', 'update', 'clone'])

type Block = { __component?: string; images?: unknown } | null | undefined

/** Whether a media value in the Document Service's input points at a file, in any of its forms. */
function holdsFile(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(holdsFile)
  if (value === null || typeof value !== 'object') return Boolean(value)
  const { set, connect, id, documentId } = value as Record<string, unknown>
  return Boolean(id || documentId) || holdsFile(set) || holdsFile(connect)
}

/**
 * Throws a ValidationError when a block of the dynamic zone `zone` of `data` is a `shared.slider`,
 * or a `section.gallery` whose `images` hold a file. An empty `images` is accepted: the Content
 * Manager sends back every field it read.
 */
export function assertNoRetiredGallery(data: Record<string, unknown>, zone: string): void {
  if (!Array.isArray(data[zone])) return
  for (const [index, block] of (data[zone] as Block[]).entries()) {
    let field: string
    let message: string
    if (block?.__component === SLIDER) {
      field = '__component'
      message =
        'shared.slider is retired: use a gallery (section.gallery) of variant slider, with its images in items'
    } else if (block?.__component === GALLERY && holdsFile(block.images)) {
      field = 'images'
      message =
        'The images of a gallery are retired: use items, each with its file, caption and credit'
    } else continue
    throw new errors.ValidationError(message, {
      errors: [{ path: [zone, String(index), field], message, name: 'ValidationError' }],
    })
  }
}

/**
 * Registers the Document Service middleware that refuses a save of an article, of the About page or
 * of a reusable block that sends a retired shape of a gallery, drafts included.
 */
export function refuseRetiredGallery(strapi: Core.Strapi): void {
  strapi.documents.use(async (context, next) => {
    if (BLOCKS_UIDS.has(context.uid) && WRITE_ACTIONS.has(context.action)) {
      const { data } = context.params as { data?: Record<string, unknown> }
      if (data) assertNoRetiredGallery(data, 'blocks')
    }
    return next()
  })
}
