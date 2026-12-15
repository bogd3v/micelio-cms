/** The readers the boot migrations use on what Strapi answers. */
import { describe, expect, it } from '@jest/globals'
import { fieldOf, textOf } from '../src/migrations/stored-value'

describe('fieldOf', () => {
  it('reads the property of an object', () => {
    expect(fieldOf({ id: 7 }, 'id', 'a row')).toBe(7)
  })

  it('reads a primitive as value.key reads it', () => {
    expect(fieldOf('row', 'id', 'a row')).toBeUndefined()
    expect(fieldOf('row', 'length', 'a row')).toBe(3)
    expect(fieldOf(0, 'id', 'a row')).toBeUndefined()
  })

  it('refuses null and undefined, naming the source', () => {
    for (const value of [null, undefined]) {
      expect(() => fieldOf(value, 'id', 'a row')).toThrow('unexpected shape of a row')
    }
  })
})

describe('textOf', () => {
  it('writes a value as a template literal writes it', () => {
    for (const value of ['slug', 7, null, undefined]) expect(textOf(value)).toBe(`${value}`)
  })
})
