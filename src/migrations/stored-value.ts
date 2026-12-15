/**
 * How the migrations read what Strapi answers: as the code did before it was typed, so that they
 * refuse nothing a boot accepted.
 */
import { memberOf } from '../utils/shape'

/**
 * The property `key` of `value`, read as `value.key` reads it: a primitive is read through its
 * object, so only `null` and `undefined` are refused.
 *
 * @throws `TypeError` when `value` is `null` or `undefined`, naming `source`.
 */
export function fieldOf(value: unknown, key: string, source: string): unknown {
  return memberOf(value === null || value === undefined ? value : Object(value), key, source)
}

/** A value as a template literal writes it. */
export function textOf(value: unknown): string {
  return String(value)
}
