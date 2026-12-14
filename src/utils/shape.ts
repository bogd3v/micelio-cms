/**
 * Reads what comes from outside the code, such as a row or a service of Strapi, without asserting
 * its type. What does not have the shape the caller reads is refused with a `TypeError` that names
 * the source, never a value.
 */

function refusal(source: string): TypeError {
  return new TypeError(`unexpected shape of ${source}`)
}

/** Whether `value` is an object with properties to read: not `null`, not an array. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * The property `key` of an object, whatever it holds; `undefined` when the object lacks it.
 *
 * @throws `TypeError` when `value` is not an object.
 */
export function memberOf(value: unknown, key: string, source: string): unknown {
  if (typeof value !== 'object' || value === null) throw refusal(source)
  return Reflect.get(value, key)
}

/**
 * `value`, when it is a string.
 *
 * @throws `TypeError` when it is not.
 */
export function stringOf(value: unknown, source: string): string {
  if (typeof value !== 'string') throw refusal(source)
  return value
}

/**
 * A stored locale as the Document Service takes it: none (`null`) gives `''`,
 * which the service reads, like an omitted `locale`, as the default locale.
 *
 * @throws `TypeError` when `value` is neither a string nor `null`.
 */
export function localeOf(value: unknown, source: string): string {
  return value === null ? '' : stringOf(value, source)
}

/**
 * `value`, when it is a list.
 *
 * @throws `TypeError` when it is not.
 */
export function listOf(value: unknown, source: string): unknown[] {
  if (!Array.isArray(value)) throw refusal(source)
  return value
}

/**
 * Calls the method `name` of a service, which keeps `this`, and returns what it answers.
 *
 * @throws `TypeError` when `target` is not an object with that method.
 */
export function callMethod(
  target: unknown,
  name: string,
  source: string,
  ...args: unknown[]
): unknown {
  const method = memberOf(target, name, source)
  if (typeof method !== 'function') throw refusal(source)
  return Reflect.apply(method, target, args)
}
