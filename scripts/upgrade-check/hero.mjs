// What the upgrade check stores and compares for the hero's background (bogd3v/micelio-cms#460):
// the released image draws a `full-bleed` hero from `media`, the image to test from `background`,
// and its boot migration (`src/migrations/hero-background.ts`) moves one to the other. The demo's
// heroes are `split`, so the check makes those of the `en` showcase `full-bleed` before the upgrade
// and compares the heroes of each shape after it. Pure data: tested in tests/upgrade-check-hero.test.js.

/** The shape a released image stores and the migration moves: a `full-bleed` hero with `media` and no `background`. */
export const OLD_SHAPE = 'hero:full-bleed:media:-'
/** The same hero after the migration. */
export const NEW_SHAPE = 'hero:full-bleed:-:background'

/**
 * SQL that turns the heroes of the `en` pages of the stopped database (the demo's showcase, draft and
 * published) into `full-bleed` heroes, with the `media` they had and no `background`: the shape a
 * release before `0.12` stores. The `es` heroes stay `split`, so the check also sees a hero that keeps
 * its `media`. Idempotent.
 */
export const SEED_HERO_SQL = `
UPDATE components_section_heroes h SET variant = 'full-bleed'
FROM pages_cmps c JOIN pages p ON p.id = c.entity_id
WHERE c.cmp_id = h.id AND c.component_type = 'section.hero' AND c.field = 'sections' AND p.locale = 'en';
`

/** SQL that prints `hero:<variant>:<media or ->:<background or ->|count` lines, one per shape of a stored hero. */
export const HERO_SHAPES_SQL = `
select 'hero:' || variant || ':' || media || ':' || background, count(*) from (
  select h.variant,
    case when exists (select 1 from files_related_mph f where f.related_type = 'section.hero' and f.related_id = h.id and f.field = 'media') then 'media' else '-' end as media,
    case when exists (select 1 from files_related_mph f where f.related_type = 'section.hero' and f.related_id = h.id and f.field = 'background') then 'background' else '-' end as background
  from components_section_heroes h
) shapes group by 1 order by 1`

/**
 * The shapes of the heroes after the upgrade, as the migration leaves them: each hero of the old
 * shape has its `background` and no `media`, and every other hero keeps its shape.
 *
 * @param {Map<string, number>} before - The count of each shape before the upgrade.
 * @returns {Map<string, number>} The count of each shape the upgrade must leave.
 */
export function expectedHeroShapes(before) {
  const expected = new Map(before);
  const moved = expected.get(OLD_SHAPE) ?? 0;
  expected.delete(OLD_SHAPE);
  if (moved > 0) expected.set(NEW_SHAPE, (expected.get(NEW_SHAPE) ?? 0) + moved);
  return expected;
}

/**
 * Each shape whose count after the upgrade is not the one {@link expectedHeroShapes} gives; a shape
 * missing on one side counts 0 there.
 *
 * @param {Map<string, number>} before - The count of each shape before the upgrade.
 * @param {Map<string, number>} after - The count of each shape after it.
 * @returns {{ name: string, before: number, expected: number, after: number }[]} The shapes that differ, by name.
 */
export function compareHeroShapes(before, after) {
  const expected = expectedHeroShapes(before);
  const names = [...new Set([...before.keys(), ...expected.keys(), ...after.keys()])].sort();
  return names
    .map((name) => ({ name, before: before.get(name) ?? 0, expected: expected.get(name) ?? 0, after: after.get(name) ?? 0 }))
    .filter((row) => row.expected !== row.after);
}
