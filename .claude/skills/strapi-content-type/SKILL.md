---
name: strapi-content-type
description: Use when adding or modifying Strapi content types, schemas, components, dynamic zones, slugs, i18n, or relations for the Micelio headless CMS.
---

# Strapi Content Type Skill

This project is a **Strapi 5 headless CMS**. Every content type exposed to front-end or mobile apps lives under `src/api/<name>/` and follows the patterns already used by `article`, `author`, `category`, `global`, `about`, and `subscriber`.

## When to use this skill

- Adding a new content type (collection or single type).
- Modifying an existing schema (`schema.json`).
- Adding shared components or dynamic zones.
- Deciding on i18n, draft/publish, slugs, or relations.

## Conventions

| Item                          | Convention                   | Example                      |
| ----------------------------- | ---------------------------- | ---------------------------- |
| Folder                        | kebab-case singular          | `src/api/event/`             |
| Schema UID                    | `api::<singular>.<singular>` | `api::event.event`           |
| Controller/Service/Route file | kebab-case                   | `event.controller.ts`        |
| Components                    | PascalCase                   | `shared.media`, `shared.seo` |

## A type that belongs to a site

A content type of `src/api` that belongs to a site (ADR-0017, section 4; `api::page.page` does) is written as `schema.ts`, `export default withSiteScope({ ... })` with `withSiteScope` from `@micelio/strapi-plugin-core/strapi-server`, and its routes carry `SITE_SCOPE_MIDDLEWARE` in `config.middlewares` (see `src/api/page/`). It is not `schema.json` plus an `index.ts`: Strapi reads the folder's file named `schema` and ignores `index`. Code that creates one outside a request passes `site: await defaultSiteRelation(strapi)` (`src/utils/default-site.ts`), and a boot migration gives the default site to the rows that predate it. A type the builder edits as a page also goes through `withPageSettings`, inside `withSiteScope` (`src/api/page/content-types/page/schema.ts`), which adds `pageType`, `visibility` and the template record (`docs/architecture/pages.md`, "Page settings").

## Minimal new content type

Create `src/api/event/content-types/event/schema.json`:

```json
{
  "kind": "collectionType",
  "collectionName": "events",
  "info": {
    "singularName": "event",
    "pluralName": "events",
    "displayName": "Event"
  },
  "options": {
    "draftAndPublish": true
  },
  "pluginOptions": {
    "i18n": {
      "localized": true
    }
  },
  "attributes": {
    "title": {
      "type": "string",
      "pluginOptions": { "i18n": { "localized": true } }
    },
    "slug": {
      "type": "uid",
      "targetField": "title"
    },
    "startDate": {
      "type": "datetime"
    }
  }
}
```

Create `src/api/event/controllers/event.ts`:

```typescript
import { factories } from '@strapi/strapi'

export default factories.createCoreController('api::event.event')
```

Create `src/api/event/services/event.ts`:

```typescript
import { factories } from '@strapi/strapi'

export default factories.createCoreService('api::event.event')
```

Create `src/api/event/routes/event.ts`:

```typescript
import { factories } from '@strapi/strapi'

export default factories.createCoreRouter('api::event.event')
```

## Re-use existing components

Use the shared components in `src/components/shared/`:

- `shared.media` — single media file
- `section.gallery` — several images (article and about `blocks`, page `sections`): `variant` (`grid` | `masonry` | `slider`), `items` of `shared.slide` (file, caption, credit). `shared.slider` and the gallery's `images` are retired: never use them in new content or a new type (#446)
- `shared.image-credit` — author, source and license of an image (`shared.media.credit`, `shared.slide.credit` of a `section.gallery` item, article `coverCredit`)
- `shared.rich-text` — rich text block
- `shared.quote` — quote block (article and About `blocks`): `title` and `body`, which every frontend renders today, and `quote` (text), `author`, `role` and `sourceUrl` (http or https, checked on publish), the field set of a `section.testimonial` item, stored and not rendered until micelio reads them (#459)
- `shared.code` — highlighted code block (article `blocks` and page `sections`): `code`, `language` (an enumeration), `filename`, `highlight` (a JSON list of line numbers), `caption`
- `shared.table` — table of data (article `blocks` and page `sections`): `caption`, `columns` (repeatable `shared.table-column`: `label`, `align` `start` | `center`), `rows` (repeatable `shared.table-row`: `cells`, a JSON list of strings, one per column), `headerColumn` (boolean)
- `shared.callout` — note, tip or warning beside the text (article `blocks` and page `sections`): `kind` (`note` | `tip` | `warning` | `danger`, default `note`), `title`, `body` (Markdown without headings), `icon` (a name of the icon catalogue), `iconStyle` (`outline` | `filled`, default `outline`), stored and not rendered until micelio reads it (#464)
- `shared.steps` — ordered list of steps, sometimes dated (article `blocks` and page `sections`): `variant` (`numbered` | `timeline`, default `numbered`), `items` (repeatable `shared.step`: `title`, `text`, `icon`, a name of the icon catalogue, and `date`), `iconStyle` (`outline` | `filled`, default `outline`), stored and not rendered until micelio reads it (#466)
- `shared.tabs` — panels of Markdown behind a row of labels (article `blocks` and page `sections`): `variant` (`tabs` | `pills`, default `tabs`), `items` (repeatable `shared.tab`: `label`, `body`, Markdown without headings, and `icon`, a name of the icon catalogue), `iconStyle` (`outline` | `filled`, default `outline`), stored and not rendered until micelio reads it (#465)
- `shared.toc` — table of contents of the page (article `blocks` and page `sections`): `title`, `depth` (an integer, 2 or 3, default 3); the list is built from the headings and never stored; the block is not rendered until micelio reads it (#456)
- `shared.comparison` — options side by side (article `blocks` and page `sections`): `variant` (`table` | `cards`, default `table`), `columns` (repeatable `shared.comparison-column`: `label`, `highlighted`), `rows` (repeatable `shared.comparison-row`: `feature`, `cells`, a repeatable `shared.comparison-cell` with one entry per column: `value`, `yes` | `no` | `partial` | `text`, and `text`), stored and not rendered until micelio reads it (#457)
- `shared.changelog` — release notes (article `blocks` and page `sections`): `entries` (repeatable `shared.changelog-entry`: `version`, `date`, `title`, `body`, Markdown without headings, and `tags`, a repeatable `shared.changelog-tag` whose `value` is `added` | `changed` | `fixed` | `removed` | `security`), stored and not rendered until micelio reads it (#450)
- `shared.badge` — short label (the `badges` of a `section.feature-item` and of an `about.project`, where they are stored and not rendered until micelio reads them, next to `stack`, #472): `label`, `icon` (a name of the icon catalogue) or `customIcon` (a brand's own mark), never both (`src/utils/badge-icons.ts`), `url`; the content API returns `customIcon` when the zone is asked with fragments (`sections.on['section.feature-grid']` > `items` > `badges` > `customIcon` is 3 levels, the zone at the top being none; `docs/architecture/pages.md`)
- `section.plan` — a plan of a `section.pricing`: `features` (one per line), `price` and `period`, which the frontend renders today, and `featureItems` (repeatable `section.plan-feature`: `text`, `included`, `icon`), `prices` (repeatable `section.plan-price`: `period` `month` | `year` | `once`, `amount`), `currency` (ISO 4217, no default), `priceNote` and `highlightLabel`, stored and not rendered until micelio reads them (#469)
- `section.media-showcase` — an image or video with text: `variant`, `title`, `text`, `media` and `link`, which the frontend renders today, and `eyebrow` and `bullets` (repeatable `section.media-bullet`: `text`, `icon`), stored and not rendered until micelio reads them (#463)
- `section.cta` — a call to action: `variant`, `title`, `text`, `primaryLink` and `secondaryLink`, which the frontend renders today, and `media` (one optional image), stored and not rendered until micelio reads it (#470)
- `shared.playground` — runnable code block (article `blocks`): `runtime`, `code`, optional `expectedOutput`, `setup` and `caption`
- `shared.reference` — bibliographic source (article `references`, cited as `[@key]`)
- `shared.translation-credit` — the fediverse actor (`actorUrl`, `https:` only) of whoever translated a locale (article `translationCredits`, localised, at most 10 per locale; ADR-0025 of micelio)
- `shared.seo` — SEO metadata

Example dynamic zone on a new content type:

```json
"blocks": {
  "type": "dynamiczone",
  "pluginOptions": { "i18n": { "localized": true } },
  "components": [
    "section.gallery",
    "shared.callout",
    "shared.changelog",
    "shared.code",
    "shared.comparison",
    "shared.media",
    "shared.playground",
    "shared.quote",
    "shared.rich-text",
    "shared.steps",
    "shared.table",
    "shared.tabs",
    "shared.toc"
  ]
}
```

## Guidelines

1. **Draft & publish**: enable only for content that needs an approval workflow (`article`, `subscriber`). Disable for global configuration (`global`, `about`).
2. **i18n**: enable localization only when the front-end needs translated content. Existing examples: `article` is localized; `subscriber` is not. `author` is localized for `bio` only; `name`, `avatar` and `email` are shared. When localizing a type that is referenced by another localized type (e.g., articles reference authors), every author must exist in every configured locale so articles can link to the author in their own locale; use `src/utils/author-locales.ts` to create missing localizations and relink articles after a new locale is added.
3. **Slugs**: add a `uid` field with `targetField` pointing to a unique title/name field.
4. **Relations**: prefer `manyToOne` from child to parent (e.g., `article` → `category`).
5. **Media**: use `allowedTypes: ["images"]` when only images are expected; use `multiple: false` for a single cover/avatar.
6. **Private fields**: mark fields with `"private": true` if they should never reach the content API (e.g., `author.email`); Strapi 5 strips them from responses, and filtering/sorting on them returns 400.
7. **Expose to the public**: after creating a content type, grant `find`/`findOne` permissions to the public role. Prefer doing this in `scripts/seed.js` (see `strapi-seeding` skill) so the front-end can read it immediately.

8. **Response fields**: when a route returns the type to the frontend (or a field is added to a type it already returns), list its keys in `src/constants/response-fields/` as `required` (the frontend reads it) or `surplus`, add the field to the seed in `tests/helpers/response-fields-seed*.ts`, and regenerate `docs/security/response-fields.md` with `npm run docs:response-fields`. A response field suite fails on a key that is not listed.

## Pages and the section catalog

`page` builds landing pages from `section.*` components (`src/components/section/`); `page.sections` also allows `shared.rich-text`, the Markdown block that articles use (`prose`), `shared.code`, the code block, `shared.table`, the table, `shared.callout`, the callout, `shared.steps`, the steps, `shared.tabs`, the tabs, `shared.toc`, the table of contents, `shared.comparison`, the comparison, and `shared.changelog`, the changelog; `section.rich-text` is retired (#445): a save that sends it is refused and its content moves to `shared.rich-text` on boot (`docs/architecture/pages.md`); the catalog is a contract with every theme (micelio ADR 0005 §11). To add a section or a variant: add the component (semantic fields only; `variant` as an `enumeration` with a `default` and `required`), add it to `page.sections`, and the frontend component, `/_theme` and every installed theme must follow in micelio. Give repeatable item components their own `collectionName` when it would collide with a section's (`components_section_testimonial_items`). Drafts may be incomplete: Strapi applies `required`, `min`/`max` and `regex` on publish.

## Verification

- Start the dev server: `npm run dev`
- Confirm the new endpoints appear at `GET /api/events` and `GET /api/events/:id`
- Check that `GET /api/events` returns data only after public permissions are set.
