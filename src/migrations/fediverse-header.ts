import type { Core } from '@strapi/strapi'
import { SITE_UID } from '@micelio/strapi-plugin-core/strapi-server'
import { storedDefaultLocale } from '../utils/i18n-locales'
import { isRecord } from '../utils/shape'
import { fieldOf } from './stored-value'

const GLOBAL_UID = 'api::global.global'

/**
 * The relation table Strapi's upload plugin keeps for every media field. Removing an attribute
 * from a schema leaves its rows here, which is what this migration reads.
 */
const MEDIA_RELATIONS_TABLE = 'files_related_mph'

/** The `global` field that #307 removed from the schema. */
const REMOVED_FIELD = 'fediverseHeader'

/** The Document Service calls this migration makes. What it passes as stored stays `unknown`. */
interface Documents {
  findFirst(params: Record<string, unknown>): Promise<unknown>
  update(params: Record<string, unknown>): Promise<unknown>
}

/**
 * Copies the image that `global.fediverseHeader` held into the `header` of the default site's
 * `fediverse` component, the field that replaced it (#303), then drops the old relation.
 *
 * @remarks
 * The attribute is gone from `global`'s schema, so the image is read from the upload plugin's
 * relation table, where Strapi leaves it. The component belongs to the default locale of
 * the default site (it is not localized, so Strapi writes it to the others). Runs after
 * `copySiteSettingsToSite`, so an upgrade has the profile of the retired single type in the site
 * before the header is added to it. A `header` that
 * is already filled is never overwritten: the old relation is dropped and the editor's image
 * stays. The relation is dropped in both cases, so an editor who later clears the header does not
 * get the old image back at the next boot, and a second run changes nothing. Without a default
 * site in the default locale or without a file behind the relation nothing is touched, and
 * the next boot tries again.
 *
 * @returns `1` when an image was copied, otherwise `0`.
 */
export async function migrateFediverseHeader(strapi: Core.Strapi): Promise<number> {
  const global: unknown = await strapi.db.query(GLOBAL_UID).findOne({ select: ['id'] })
  if (!global) return 0
  const globalId = fieldOf(global, 'id', GLOBAL_UID)

  const connection = strapi.db.connection
  const relation: unknown = await connection(MEDIA_RELATIONS_TABLE)
    .where({ related_type: GLOBAL_UID, related_id: globalId, field: REMOVED_FIELD })
    .orderBy('order', 'asc')
    .first()
  if (!relation) return 0

  const defaultLocale = await storedDefaultLocale(strapi)
  const settings: Documents = strapi.documents(SITE_UID)
  const site: unknown = await settings.findFirst({
    filters: { isDefault: true },
    locale: defaultLocale,
    populate: { fediverse: { populate: { header: true } } },
  })
  if (!site) return 0

  const fileId = fieldOf(relation, 'file_id', MEDIA_RELATIONS_TABLE)
  const file: unknown = await connection('files').where({ id: fileId }).first('id')
  const drop = () =>
    connection(MEDIA_RELATIONS_TABLE)
      .where({ related_type: GLOBAL_UID, related_id: globalId, field: REMOVED_FIELD })
      .delete()

  // A relation whose file is gone is left as it is: there is nothing to copy, and the next boot
  // looks again.
  if (!file) return 0
  const stored = fieldOf(site, 'fediverse', SITE_UID)
  const component = isRecord(stored) ? stored : null
  if (component?.header) {
    await drop()
    return 0
  }

  // The component keeps its other fields: only `header` is given for an existing one.
  const header = fieldOf(file, 'id', 'files')
  const fediverse = component ? { id: component.id, header } : { header }
  await settings.update({
    documentId: fieldOf(site, 'documentId', SITE_UID),
    locale: defaultLocale,
    data: { fediverse },
  })
  await drop()
  return 1
}
