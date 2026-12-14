import { describe, expect, it } from '@jest/globals'
import { elementAt, present } from './helpers/elements'

describe('the helpers for reads that may find nothing', () => {
  it('returns the element at the index, a falsy one included', () => {
    expect(elementAt([0, 1], 0)).toBe(0)
    expect(elementAt(['a', ''], 1)).toBe('')
  })

  it('fails with the index and the length when there is no element', () => {
    expect(() => elementAt(['a'], 1)).toThrow('No element at index 1: the list has 1')
    expect(() => elementAt([], -1)).toThrow('No element at index -1: the list has 0')
  })

  it('returns a value that is there, a falsy one included', () => {
    expect(present(0, 'the count')).toBe(0)
    expect(present(null, 'the locale')).toBeNull()
  })

  it('fails with the name of the value that is missing', () => {
    expect(() => present(undefined, 'the csp header')).toThrow('Missing the csp header')
  })
})
