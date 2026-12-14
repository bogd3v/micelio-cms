import type { Core, Schema, UID } from '@strapi/strapi'

function isComponentUid(strapi: Core.Strapi, uid: string): uid is UID.Component {
  return uid in strapi.components
}

/**
 * The attributes of a registered component.
 *
 * @throws `Error` when no component has that uid.
 */
export function componentAttributes(strapi: Core.Strapi, uid: string): Schema.Attributes {
  const component = isComponentUid(strapi, uid) ? strapi.components[uid] : undefined
  if (!component) throw new Error(`The component ${uid} is not registered`)
  return component.attributes
}
