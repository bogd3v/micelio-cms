/**
 * The readers of `src/utils/shape.ts` that `src/utils/` reads Strapi's answers with: each reads a
 * value as the plain JavaScript it replaces did (`value?.key`, `value.key`, `key in value`, a call),
 * and refuses only where that JavaScript threw.
 */
import { describe, expect, it } from '@jest/globals'
import type { Core } from '@strapi/strapi'
import { defaultSiteDocumentId } from '../src/utils/default-site'
import {
  callFunction,
  hasMember,
  objectOf,
  optionalMember,
  propertyOf,
  textOf,
} from '../src/utils/shape'

const SOURCE = 'the test'

describe('optionalMember', () => {
  it('reads nothing from null and undefined, as ?. does', () => {
    expect(optionalMember(null, 'id')).toBeUndefined()
    expect(optionalMember(undefined, 'id')).toBeUndefined()
  })

  it('reads an object, an array and a primitive through its object', () => {
    expect(optionalMember({ id: 3 }, 'id')).toBe(3)
    expect(optionalMember(['a', 'b'], '1')).toBe('b')
    expect(optionalMember('abc', 'length')).toBe(3)
  })
})

describe('propertyOf', () => {
  it('refuses null and undefined, as reading a property of them does', () => {
    expect(() => propertyOf(null, 'id', SOURCE)).toThrow(`unexpected shape of ${SOURCE}`)
    expect(() => propertyOf(undefined, 'id', SOURCE)).toThrow(TypeError)
  })

  it('reads an object and a primitive through its object', () => {
    expect(propertyOf({ id: 3 }, 'id', SOURCE)).toBe(3)
    expect(propertyOf('abc', 'length', SOURCE)).toBe(3)
    expect(propertyOf(5, 'id', SOURCE)).toBeUndefined()
  })
})

describe('textOf', () => {
  it('writes a value as a template literal does', () => {
    expect(textOf('a')).toBe('a')
    expect(textOf(5)).toBe('5')
    expect(textOf(null)).toBe('null')
    expect(textOf({})).toBe('[object Object]')
  })
})

describe('callFunction', () => {
  it('calls a function with its arguments and returns what it answers', () => {
    expect(callFunction((a: unknown, b: unknown) => [a, b], SOURCE, 1, 2)).toEqual([1, 2])
  })

  it('refuses what is not a function, as calling it would', () => {
    expect(() => callFunction({}, SOURCE)).toThrow(`unexpected shape of ${SOURCE}`)
    expect(() => callFunction(undefined, SOURCE)).toThrow(TypeError)
  })
})

describe('objectOf and hasMember', () => {
  it('take an object, an array and a function', () => {
    const value = { theme: undefined }
    expect(objectOf(value, SOURCE)).toBe(value)
    expect(hasMember(value, 'theme', SOURCE)).toBe(true)
    expect(hasMember({}, 'theme', SOURCE)).toBe(false)
    expect(hasMember([], 'length', SOURCE)).toBe(true)
    expect(hasMember(() => undefined, 'name', SOURCE)).toBe(true)
  })

  it('refuse a primitive, null and undefined, as `in` does', () => {
    for (const value of ['theme', 5, true, null, undefined]) {
      expect(() => objectOf(value, SOURCE)).toThrow(`unexpected shape of ${SOURCE}`)
      expect(() => hasMember(value, 'theme', SOURCE)).toThrow(TypeError)
    }
  })
})

describe('defaultSiteDocumentId', () => {
  /** A Strapi whose database answers the default site's row with `row`. */
  const strapiWith = (row: unknown): Core.Strapi =>
    ({ db: { query: () => ({ findOne: async () => row }) } }) as unknown as Core.Strapi

  it('gives the stored documentId, or null when there is no default site', async () => {
    expect(await defaultSiteDocumentId(strapiWith({ documentId: 'site-1' }))).toBe('site-1')
    expect(await defaultSiteDocumentId(strapiWith(null))).toBeNull()
    expect(await defaultSiteDocumentId(strapiWith({ documentId: null }))).toBeNull()
  })

  it('refuses a stored documentId that is not a string', async () => {
    await expect(defaultSiteDocumentId(strapiWith({ documentId: 7 }))).rejects.toThrow(
      'unexpected shape of plugin::micelio.site'
    )
  })
})
