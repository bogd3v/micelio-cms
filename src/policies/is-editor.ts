import type { Core } from '@strapi/strapi'
import { SECURITY_EVENTS } from '../constants/security-events'
import { logAccessRefusal } from '../utils/access-log'
import { canReadDrafts } from '../utils/drafts-access'
import { isRecord, memberOf } from '../utils/shape'

type RequestState = Parameters<typeof canReadDrafts>[0]

/**
 * Whether `value` is a request state: an object. `canReadDrafts` reads each part with `?.` and
 * compares it to a literal, so a part of another shape never lets anyone through.
 */
function isRequestState(value: unknown): value is RequestState {
  return isRecord(value)
}

/** Lets through only users-permissions users with the Editor role (403 otherwise, and the refusal is logged). */
const isEditor: Core.PolicyHandler = (policyContext, _config, { strapi }) => {
  // On content API routes the policy context wraps the Koa context, `state` included.
  const state = memberOf(policyContext, 'state', 'the policy context')
  const allowed = isRequestState(state) && canReadDrafts(state)
  if (!allowed) {
    logAccessRefusal(strapi, policyContext, SECURITY_EVENTS.accessEditorRefused, 'not-editor')
  }
  return allowed
}

export default isEditor
