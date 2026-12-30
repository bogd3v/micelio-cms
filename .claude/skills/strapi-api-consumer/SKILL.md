---
name: strapi-api-consumer
description: Use when the user asks how front-end or mobile apps consume this Strapi backend, including REST endpoints, populate, filters, sorting, pagination, localization, public permissions, CORS, or API tokens.
---

# Strapi API Consumer Skill

This backend is designed to be consumed by external apps over **REST**. The default base path for content APIs is `/api/<plural-name>`.

## When to use this skill

- Building or documenting a front-end/mobile consumer.
- Deciding which fields/relations to expose.
- Troubleshooting 403/404 responses from the API.
- Adding CORS, API tokens, or public permissions.

## Default REST endpoints

For a content type with `pluralName: articles`:

| Method | Endpoint            | Action                 |
| ------ | ------------------- | ---------------------- |
| GET    | `/api/articles`     | List                   |
| GET    | `/api/articles/:id` | Single entry           |
| POST   | `/api/articles`     | Create (authenticated) |
| PUT    | `/api/articles/:id` | Update (authenticated) |
| DELETE | `/api/articles/:id` | Delete (authenticated) |

### Article search

`GET /api/articles/search?q=…&locale=es&content=1&limit=10` is public (`auth: false`) and returns only published articles, newest first. Without `content` it searches the title; with `content=1` also the description and the body (the private `plainText` field, computed from `blocks` on every save and backfilled at bootstrap). `q` needs at least 3 characters; `limit` caps at 50. Each result has `documentId`, `slug`, `title`, `description`, `publishedAt`, `locale`, `category { slug, name }`, `matchedIn` (`title` | `description` | `content`) and a plain-text `snippet` around the match. The snippet is **not** escaped: escape it before wrapping the match in `<mark>`.

Single types use the same path but return one object:

- `GET /api/global`
- `GET /api/about`

## Population

Strapi does **not** return relations or media by default. Populate them explicitly:

```http
GET /api/articles?populate=*
GET /api/articles?populate[author][fields][0]=name&populate[author][fields][1]=avatar
GET /api/articles?populate[cover][fields][0]=url
GET /api/articles?populate[blocks][populate][file][fields][0]=url
```

For dynamic-zone media blocks (`shared.media`, `section.gallery`), populate the nested `file` field so consumers receive real URLs. `populate=*` only reaches one level, so the article page populates figures and their credits explicitly:

```js
populate: {
  cover: true,
  coverCredit: true,
  blocks: {
    on: {
      'shared.media': { populate: { file: true, credit: true } },
      'section.gallery': { populate: { items: { populate: { file: true, credit: true } } } },
      'shared.code': true,
      'shared.table': { populate: '*' },
      'shared.callout': true,
      'shared.steps': { populate: { items: true } },
      'shared.tabs': { populate: { items: true } },
      'shared.toc': true,
      'shared.comparison': { populate: { columns: true, rows: { populate: { cells: true } } } },
      'shared.changelog': { populate: { entries: { populate: { tags: true } } } },
      'shared.playground': true,
    },
  },
}
```

With fragments (`on`), a component that is not named is **dropped** from the response, so every block type the page renders must be listed.

Each figure has a `caption` and a `credit` (`shared.image-credit`, see the `strapi-media` skill); the frontend maps `kind` and `license` to labels and license URLs and numbers figures (`FIG. nn`). Read the images of a gallery from `items` (one caption and credit per image), not from `images`, which is retired and empty, as `shared.slider` is (#446).

Playgrounds (`shared.playground`, micelio's heavy island of ADR 0006) are code the reader can run: `runtime` (`python` | `sql` | `javascript`), `code` (≤ 5,000 characters), and optionally `expectedOutput` (≤ 5,000, shown without running and as the no-JS fallback), `setup` (≤ 20,000, hidden code run before `code`, e.g. SQL tables) and `caption`. They have no nested fields, so `'shared.playground': true` returns them whole. Drafts may lack `runtime` or `code`; publishing requires both. Only the caption goes into `plainText` and search.

Code blocks (`shared.code`, in article `blocks` and page `sections`) are code the server highlights: `code`, `language` (one of the languages of the server's highlighter, or `null`), `filename`, `highlight` (a list of line numbers, or `null`) and `caption`. They have no nested fields, so `'shared.code': true` returns them whole.

Tables (`shared.table`, in article `blocks` and page `sections`) are a table of data: `caption`, `columns` (each a `label` and an `align`, `start` or `center`, or `null`), `rows` (each `cells`, a list of strings, one per column in the order of the columns) and `headerColumn` (`true` when the first column is a header, or `null`). The columns and rows are components, so `'shared.table': { populate: '*' }` returns them.

Callouts (`shared.callout`, in article `blocks` and page `sections`) are a note beside the text: `kind` (`note`, `tip`, `warning` or `danger`), `title` (or `null`), `body` (Markdown), `icon` (a name of the icon catalogue, or `null`) and `iconStyle` (`outline` or `filled`). They have no nested fields, so `'shared.callout': true` returns them whole. Show the kind as text, not only as a colour.

Steps (`shared.steps`, in article `blocks` and page `sections`) are an ordered list: `variant` (`numbered` or `timeline`), `items` (each a `title`, a `text`, an `icon`, a name of the icon catalogue or `null`, and a `date`, `YYYY-MM-DD` or `null`) in the order to show them (show the `date` in the `timeline` variant only), and `iconStyle` (`outline` or `filled`), one for every step. The steps are components, so `'shared.steps': { populate: { items: true } }` returns them.

Tabs (`shared.tabs`, in article `blocks` and page `sections`) are panels of text, one per label: `variant` (`tabs` or `pills`), `items` (each a `label`, a `body`, Markdown, and an `icon`, a name of the icon catalogue or `null`) in the order to show them, and `iconStyle` (`outline` or `filled`), one for every tab. The tabs are components, so `'shared.tabs': { populate: { items: true } }` returns them. Without JavaScript, show every panel under its label.

Tables of contents (`shared.toc`, in article `blocks` and page `sections`) hold no list: `title` (or `null`) and `depth` (`2` or `3`), the deepest heading level to show. A draft may hold a `depth` below `2` or none (`null`): use `3`. Build the links from the headings of the page. They have no nested fields, so `'shared.toc': true` returns them whole.

Comparisons (`shared.comparison`, in article `blocks` and page `sections`) are options side by side: `variant` (`table` or `cards`), `columns` (each a `label` and `highlighted`) and `rows` (each a `feature` and its `cells`, one per column in the order of the columns). A cell has a `value`, `yes`, `no`, `partial` or `text`: show `text` only when the value is `text`, and show the other three as words in the page's language, not only as an icon or a colour. A `text` cell may hold no `text` (`null`), even when published: say so in words (such as "not specified"), never an empty cell. The cells are two levels down, so `populate: '*'` misses them: use `'shared.comparison': { populate: { columns: true, rows: { populate: { cells: true } } } }`.

Changelogs (`shared.changelog`, in article `blocks` and page `sections`) are release notes: `entries`, each with a `version`, a `date` (`YYYY-MM-DD`), a `title` and a `body` (Markdown), either of which may be `null`, and `tags`, a list that may be empty. A tag has a `value`, `added`, `changed`, `fixed`, `removed` or `security`: show it as a word in the page's language, and once if it is repeated. The entries come in the order the editor wrote them: sort them by `date` to show the newest first. The tags are two levels down, so `populate: '*'` misses them: use `'shared.changelog': { populate: { entries: { populate: { tags: true } } } }`.

## Filtering, sorting, and pagination

Filter:

```http
GET /api/articles?filters[slug][$eq]=hello-world
GET /api/articles?filters[category][name][$eq]=Tech
```

Sort:

```http
GET /api/articles?sort[0]=publishedAt:desc
```

Categories: the redesign has five, kept in sync on every boot by `src/migrations/consolidate-categories.ts`. Paint and filter them by `key`, a stable enumeration that does not depend on the visible `name`:

```http
GET /api/categories?sort=order&locale=es
GET /api/categories?sort=order&locale=en
GET /api/articles?locale=en&filters[category][slug][$eq]=privacidad
```

| `slug`       | `name` (es)             | English name            | `featured` | `order` |
| ------------ | ----------------------- | ----------------------- | ---------- | ------- |
| `privacidad` | Privacidad              | Privacy                 | true       | 1       |
| `diy`        | DIY · Hazlo tú mismo    | DIY · Do it yourself    | true       | 2       |
| `ia`         | Inteligencia artificial | Artificial intelligence | false      | 3       |
| `software`   | Desarrollo de software  | Software development    | false      | 4       |
| `linux`      | Linux y código abierto  | Linux and open source   | false      | 5       |

Categories are localized: `name` and `description` change with `locale` (`es` is the default), while `slug`, `featured`, `color` and `order` are shared by every locale. An article populates the category row of its own locale. Categories outside the redesign have `order` set to `null` and may exist only in Spanish.

Reading path: each category has an ordered list of articles, chosen by the editor rather than by date. An article's `pathOrder` (integer ≥ 1, shared by every locale) is its position on its category's path; articles with `pathOrder` set to `null` are not on it. Filter by the category and sort by the position:

```http
GET /api/articles?locale=es&filters[category][slug][$eq]=privacidad&filters[pathOrder][$notNull]=true&sort=pathOrder:asc
```

Tags: `plugin::micelio.tag`, many-to-many with articles (`article.tags` ↔ `tag.articles`). Like categories, tags are localized: `name` changes with `locale` (`Privacidad` / `Privacy`), while `slug` is shared by every locale, so a `?tag=<slug>` filter survives a language switch. The public role gets `find`/`findOne` on tags at every boot (`src/migrations/public-tag-permissions.ts`), because `populate[tags]` fails the whole request without it.

```http
GET /api/articles?locale=es&filters[tags][slug][$eq]=vue&populate[tags][fields][0]=name&populate[tags][fields][1]=slug
GET /api/tags?locale=es&fields[0]=name&fields[1]=slug&pagination[pageSize]=100&populate[articles][fields][0]=id&populate[articles][filters][locale][$eq]=es
```

`populate[articles]` on a tag returns only published articles, so its length is the tag's count of visible articles.

"N of M read" takes M from `meta.pagination.total`; which ones are read is tracked by the frontend.

References: an article's sources are the repeatable `references` component (`shared.reference`, shared by every locale), returned only with `populate`:

```http
GET /api/articles?locale=es&filters[slug][$eq]=que-es-rag&populate[references]=true
```

Each entry has `key`, `type` (`journal` | `conference` | `preprint` | `book` | `chapter` | `web` | `software` | `docs`), `authors` (already in APA form), `year` (may be `s. f.`), `title`, and optionally `language` (BCP 47 tag of the source, e.g. `en`, `pt-BR`, `zh-Hant`; empty means the page's language, so the frontend sets `lang` on the title only when it is present), `container`, `volume`, `issue`, `pages`, `venueLabel`, `doi` (bare, e.g. `10.1145/3571730`), `url` and `accessedAt` (date). The backend does not format APA: the frontend builds it from these fields. The Markdown of `shared.rich-text` and `shared.quote` blocks cites them as `[@key]`, or `[@a; @b]` for several; `[@key]` inside code or followed by `(url)` is not a citation. The number `[n]` is not stored: it is the order in which each key first appears across `blocks`. Saving an article that cites an unknown key, repeats a key or has a malformed key, DOI, URL or language fails with a validation error; uncited references are allowed (list them after the cited ones). `plainText` and search snippets have the markers removed.

Pagination (`config/api.ts` sets `defaultLimit: 25`, `maxLimit: 100`):

```http
GET /api/articles?pagination[page]=1&pagination[pageSize]=10
```

## Localization

Content types with `"i18n": { "localized": true }` accept a `locale` query param:

```http
GET /api/articles?locale=en
GET /api/articles?locale=es
```

## Public permissions

The seed script (`scripts/seed.js`) grants read access for public consumers:

```javascript
await setPublicPermissions({
  article: ['find', 'findOne'],
  category: ['find', 'findOne'],
  // tag: ['find', 'findOne'] is granted at bootstrap instead (see Tags above)
  author: ['find', 'findOne'],
  global: ['find', 'findOne'],
  about: ['find', 'findOne'],
  subscriber: ['create'],
})
```

Authors (`api::author.author`) are readable by the public role via their UID on `find` and `findOne`, but `email` is `private: true` and never returned. For custom API tokens (e.g., the frontend and build tokens), add the `api::author.author.find` permission; production's hand-made frontend token must be updated in the admin panel after deploying if it lacks this permission.

If a public request returns 403, add the missing action here and re-run `npm run seed:example`.

## Authenticated endpoints

For write/update/delete operations, use **API tokens** or the **Users & Permissions** plugin:

1. Generate an API token in the Strapi admin: **Settings → API Tokens → Create new API Token**.
2. Send it as `Authorization: Bearer <token>`.
3. Assign the appropriate role permissions.

## CORS

`strapi::cors` is enabled by default in `config/middlewares.ts`. For stricter rules, configure the `cors` object in `config/middlewares.ts` or via `config/plugins.ts`.

## Response shape

Collection responses wrap data in `data` and metadata in `meta`:

```json
{
  "data": [...],
  "meta": {
    "pagination": { "page": 1, "pageSize": 25, "pageCount": 1, "total": 5 }
  }
}
```

Single responses return `data` directly.

## Health check

Use the custom endpoint for uptime checks:

```http
GET /_health
```

Response: `{ "status": "ok", "timestamp": "..." }`

## Do not

- Expose internal fields such as `confirmationToken` or draft entries to public consumers.
- Rely on default responses to include media or relations — always design population explicitly.
