/**
 * Checks on a page's sections that the component schemas cannot express.
 * Required fields, variants, link formats and item counts are schema rules,
 * which Strapi applies on publish (drafts may be incomplete).
 */

import type { Core } from '@strapi/strapi'
import { errors } from '@strapi/utils'
import { assertNoRetiredGallery } from './retired-gallery'
import { optionalMember, stringOf, textOf } from './shape'

const FILE_UID = 'plugin::upload.file'
const MODEL_EXTENSIONS = ['.glb', '.gltf']
/** The retired Markdown section (#445): it stays in the zone for one release, closed to writes. */
const RETIRED_RICH_TEXT = 'section.rich-text'

function reject(index: number, field: string, message: string): never {
  throw new errors.ValidationError(message, {
    errors: [{ path: ['sections', String(index), field], message, name: 'ValidationError' }],
  })
}

/** Whether a relation value in the Document Service's input points at something. */
function isRelationSet(value: unknown): boolean {
  if (value === null || value === undefined || value === '') return false
  if (typeof value !== 'object') return true
  const connect = optionalMember(value, 'connect')
  const set = optionalMember(value, 'set')
  if (Array.isArray(connect) || Array.isArray(set)) {
    return (
      Number(optionalMember(connect, 'length') ?? 0) + Number(optionalMember(set, 'length') ?? 0) >
      0
    )
  }
  return Boolean(optionalMember(value, 'documentId') || optionalMember(value, 'id'))
}

function mediaId(value: unknown): number | null {
  if (typeof value === 'number') return value
  if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value)
  const id = value && typeof value === 'object' ? optionalMember(value, 'id') : undefined
  return typeof id === 'number' ? id : null
}

/**
 * Rejects a `post-list` that names both a category and a tag (it lists one or
 * the other, or the latest articles), a `scene` whose model is not a glTF
 * file (`.glb` or `.gltf`), which the frontend's 3D island could not load, and
 * any `section.rich-text`: that component is retired (#445), its content moved
 * to `shared.rich-text` (`prose`) by the boot migration `src/migrations/prose.ts`.
 * It also rejects the retired shapes of a gallery (`assertNoRetiredGallery`, #446).
 */
export async function assertPageSectionsValid(
  strapi: Core.Strapi,
  data: Record<string, unknown>
): Promise<void> {
  if (!Array.isArray(data.sections)) return
  assertNoRetiredGallery(data, 'sections')
  const sections: unknown[] = data.sections

  for (const [index, section] of sections.entries()) {
    const component = optionalMember(section, '__component')
    if (component === RETIRED_RICH_TEXT) {
      reject(
        index,
        '__component',
        'section.rich-text is retired: use prose, the Rich text block of the shared category (shared.rich-text)'
      )
    }
    if (component === 'section.post-list') {
      if (
        isRelationSet(optionalMember(section, 'category')) &&
        isRelationSet(optionalMember(section, 'tag'))
      ) {
        reject(index, 'tag', 'A post list shows a category or a tag, not both')
      }
    }
    if (component === 'section.scene') {
      const id = mediaId(optionalMember(section, 'model'))
      if (id === null) continue
      const file: unknown = await strapi.db.query(FILE_UID).findOne({
        select: ['ext', 'name'],
        where: { id },
      })
      const ext = stringOf(optionalMember(file, 'ext') ?? '', FILE_UID).toLowerCase()
      if (!MODEL_EXTENSIONS.includes(ext)) {
        const name = optionalMember(file, 'name') ?? id
        reject(
          index,
          'model',
          `A scene's model must be a .glb or .gltf file, not "${textOf(name)}"`
        )
      }
    }
  }
}
