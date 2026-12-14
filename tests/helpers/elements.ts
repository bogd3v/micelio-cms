/**
 * Reads that `noUncheckedIndexedAccess` types as possibly `undefined`: each returns the value, or
 * throws and so fails the test with what is missing, instead of a later `TypeError`.
 */

/**
 * The element of `list` at `index`.
 *
 * @throws `Error` when there is none, with the index and the length of the list.
 */
export function elementAt<T>(list: ArrayLike<T>, index: number): T {
  const element = list[index]
  if (element === undefined) {
    throw new Error(`No element at index ${index}: the list has ${list.length}`)
  }
  return element
}

/**
 * `value`, for a read by key or a `find` that must have found something.
 *
 * @param name - What was read, for the message.
 * @throws `Error` when `value` is `undefined`.
 */
export function present<T>(value: T | undefined, name: string): T {
  if (value === undefined) {
    throw new Error(`Missing ${name}`)
  }
  return value
}
