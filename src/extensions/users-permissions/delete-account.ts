import type { Core } from '@strapi/strapi'
import { COMMENT_UID } from '../../constants/uids'
import { callMethod, listOf, memberOf } from '../../utils/shape'

const USER_UID = 'plugin::users-permissions.user'
const USER_SERVICE = 'the users-permissions user service'

/** Author shown on the comments of a deleted account. */
const ANONYMOUS_AUTHOR = { id: 'anonymous', name: 'Anónimo' }

/**
 * Deletes a users-permissions user for good and keeps their comments
 * published as «Anónimo»: the relation to the user, their email and avatar
 * are removed from each comment. One transaction, so a failure leaves both
 * the user and the comments as they were.
 */
export async function deleteAccount(strapi: Core.Strapi, userId: number): Promise<void> {
  await strapi.db.transaction(async () => {
    // The relation lives in a join table: find the comments through it, then
    // clear it with an update per comment (updateMany doesn't touch relations).
    const comments = listOf(
      await strapi.db.query(COMMENT_UID).findMany({
        select: ['id'],
        where: { authorUser: { id: userId } },
      }),
      'the comments of a deleted account'
    )

    for (const comment of comments) {
      await strapi.db.query(COMMENT_UID).update({
        where: { id: memberOf(comment, 'id', 'a comment of a deleted account') },
        data: {
          authorUser: null,
          authorId: ANONYMOUS_AUTHOR.id,
          authorName: ANONYMOUS_AUTHOR.name,
          authorEmail: null,
          authorAvatar: null,
        },
      })
    }

    // Also revokes the user's refresh sessions.
    await callMethod(strapi.plugin('users-permissions').service('user'), 'remove', USER_SERVICE, {
      id: userId,
    })
  })
}

/** Whether `password` is the current password of the user. */
export async function checkPassword(
  strapi: Core.Strapi,
  userId: number,
  password: unknown
): Promise<boolean> {
  if (typeof password !== 'string' || password.length === 0) return false

  const user: unknown = await strapi.db
    .query(USER_UID)
    .findOne({ select: ['id', 'password'], where: { id: userId } })
  if (user === null || user === undefined) return false
  const stored = memberOf(user, 'password', 'a user row')
  if (typeof stored !== 'string' || stored === '') return false

  const matches = await callMethod(
    strapi.plugin('users-permissions').service('user'),
    'validatePassword',
    USER_SERVICE,
    password,
    stored
  )
  return matches === true
}
