import { describe, expect, it } from '@jest/globals'
import {
  compareHeroShapes,
  expectedHeroShapes,
  HERO_SHAPES_SQL,
  NEW_SHAPE,
  OLD_SHAPE,
  SEED_HERO_SQL,
} from '../scripts/upgrade-check/hero.mjs'

// What the upgrade check stores and compares for the hero's background (#460, fourth pull
// request). The Docker run is not in Jest; these keep the seed, the query and the comparison
// consistent with each other.

const SPLIT = 'hero:split:media:-'

describe('upgrade check: the hero background', () => {
  it('stores the old shape on the en heroes only, as full-bleed with their media', () => {
    expect(SEED_HERO_SQL).toContain("SET variant = 'full-bleed'")
    expect(SEED_HERO_SQL).toContain("p.locale = 'en'")
    expect(SEED_HERO_SQL).not.toMatch(/files_related_mph/)
  })

  it('reads each shape as variant, media and background', () => {
    expect(OLD_SHAPE).toBe('hero:full-bleed:media:-')
    expect(NEW_SHAPE).toBe('hero:full-bleed:-:background')
    expect(HERO_SHAPES_SQL).toContain("f.field = 'media'")
    expect(HERO_SHAPES_SQL).toContain("f.field = 'background'")
    expect(HERO_SHAPES_SQL).toContain("f.related_type = 'section.hero'")
  })

  it('expects every full-bleed hero stored with media to have it as its background, and the others unchanged', () => {
    const before = new Map([
      [OLD_SHAPE, 2],
      [NEW_SHAPE, 1],
      ['hero:full-bleed:media:background', 1],
      [SPLIT, 2],
    ])
    expect(expectedHeroShapes(before)).toEqual(
      new Map([
        [NEW_SHAPE, 3],
        ['hero:full-bleed:media:background', 1],
        [SPLIT, 2],
      ])
    )
  })

  it('passes when the upgrade left the shapes the migration leaves', () => {
    const before = new Map([
      [OLD_SHAPE, 2],
      [SPLIT, 2],
    ])
    const after = new Map([
      [NEW_SHAPE, 2],
      [SPLIT, 2],
    ])
    expect(compareHeroShapes(before, after)).toEqual([])
  })

  it('names each shape that differs: a hero left in media, or another hero moved', () => {
    const before = new Map([
      [OLD_SHAPE, 2],
      [SPLIT, 2],
    ])
    const after = new Map([
      [OLD_SHAPE, 2],
      [SPLIT, 1],
      ['hero:split:-:background', 1],
    ])
    expect(compareHeroShapes(before, after)).toEqual([
      { name: NEW_SHAPE, before: 0, expected: 2, after: 0 },
      { name: OLD_SHAPE, before: 2, expected: 0, after: 2 },
      { name: 'hero:split:-:background', before: 0, expected: 0, after: 1 },
      { name: SPLIT, before: 2, expected: 2, after: 1 },
    ])
  })
})
