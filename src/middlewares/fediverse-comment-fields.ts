import type { Core } from '@strapi/strapi'
import { isCommentsApiPath } from '../utils/comments-path'
import { COMMENT_UID } from '../constants/uids'
import { isRecord, listOf, memberOf } from '../utils/shape'

const COMMENT_ROW = 'a comment row'

/** What a comment row holds in the two columns, as the database answers; absent or `undefined` is read as `null`. */
interface FediverseFields {
  fediverseUri: unknown
  fediverseActorHandle: unknown
}

type CommentNode = Record<string, unknown>

/**
 * Walks the shapes the comments plugin returns — a bare array (hierarchy), a
 * single comment, or `{ data: [...] }` (flat / per-author), with nested
 * `children` arrays — and calls `visit` on every comment.
 */
function walkComments(value: unknown, visit: (comment: CommentNode, id: number) => void): void {
  if (Array.isArray(value)) {
    for (const item of value) walkComments(item, visit)
    return
  }
  if (!isRecord(value)) return

  const node = value
  if (typeof node.id === 'number' && 'content' in node) visit(node, node.id)
  if ('data' in node) walkComments(node.data, visit)
  if ('children' in node) walkComments(node.children, visit)
}

/**
 * Adds `fediverseUri` and `fediverseActorHandle` to every comment of a
 * response body, in place, from `fieldsById`. Comments without a row get
 * `null` for both, so clients can rely on the keys being present.
 */
export function attachFediverseFields(
  body: unknown,
  fieldsById: ReadonlyMap<unknown, FediverseFields>
): void {
  walkComments(body, (comment, id) => {
    const fields = fieldsById.get(id)
    comment.fediverseUri = fields?.fediverseUri ?? null
    comment.fediverseActorHandle = fields?.fediverseActorHandle ?? null
  })
}

/**
 * The comments plugin parses its responses through a fixed schema that drops
 * every attribute it does not declare, including the fediverse fields added
 * in `src/extensions/comments`. This puts them back with one query per
 * response, so the frontend can label fediverse replies and link to them.
 */
export default (_config: unknown, { strapi }: { strapi: Core.Strapi }) =>
  async (
    ctx: { method: string; path: string; status: number; body?: unknown },
    next: () => Promise<unknown>
  ): Promise<void> => {
    await next()

    if (ctx.method !== 'GET' || !isCommentsApiPath(ctx.path)) return
    if (ctx.status !== 200 || ctx.body === null || ctx.body === undefined) return

    const ids = new Set<number>()
    walkComments(ctx.body, (_comment, id) => ids.add(id))
    if (ids.size === 0) return

    const rows = listOf(
      await strapi.db.query(COMMENT_UID).findMany({
        select: ['id', 'fediverseUri', 'fediverseActorHandle', 'blocked', 'removed'],
        where: { id: { $in: [...ids] } },
      }),
      'the comments of a response'
    )

    // Blocked or removed replies keep their place in the thread, but don't
    // point at the original note: a moderator hid it, or its author deleted it.
    const visible = new Map<unknown, FediverseFields>()
    for (const row of rows) {
      if (memberOf(row, 'blocked', COMMENT_ROW) || memberOf(row, 'removed', COMMENT_ROW)) continue
      visible.set(memberOf(row, 'id', COMMENT_ROW), {
        fediverseUri: memberOf(row, 'fediverseUri', COMMENT_ROW),
        fediverseActorHandle: memberOf(row, 'fediverseActorHandle', COMMENT_ROW),
      })
    }
    attachFediverseFields(ctx.body, visible)
  }
