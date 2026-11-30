---
name: strapi-media
description: Use when the user asks about images, file uploads, media fields, upload provider, image optimizer, breakpoints, or production upload storage for the Micelio CMS.
---

# Strapi Media Skill

Media handling is central to the CMS. Images are used for article covers, author avatars, the site favicon, SEO share images, and inside dynamic-zone blocks.

## When to use this skill

- Adding or changing media fields.
- Configuring the upload provider or image optimizer.
- Debugging missing images after deployment.
- Adding new breakpoints or formats.

## Configuration

Upload provider and image optimizer settings are in `config/plugins.ts`:

```typescript
upload: {
  config: {
    provider: '@strapi/provider-upload-local',
    providerOptions: {
      destination: env('UPLOAD_PATH', '/var/www/micelio-cms/uploads'),
    },
    breakpoints: {
      xlarge: 1920,
      large: 1000,
      medium: 750,
      small: 500,
    },
  },
},
'image-optimizer': {
  enabled: true,
  config: {
    defaultChoice: 'global',
    defaultMode: 'webp',
    webpQuality: 82,
    jpegQuality: 80,
    pngCompressionLevel: 9,
  },
},
```

## Media fields in schemas

Example cover field on `article`:

```json
"cover": {
  "type": "media",
  "pluginOptions": { "i18n": { "localized": true } },
  "multiple": false,
  "required": false,
  "allowedTypes": ["images", "files", "videos"]
}
```

Example avatar field on `author`:

```json
"avatar": {
  "type": "media",
  "multiple": false,
  "required": false,
  "allowedTypes": ["images"]
}
```

## Shared media components

- `shared.media` — single file, intended for one image/video, with a per-use `caption` and `credit`.
- `shared.slider` — gallery. `items` (repeatable `shared.slide`: `file`, `caption`, `credit`) gives each image its own caption and credit. `files` is legacy: at bootstrap `src/migrations/slider-items.ts` copies a slider's `files` into `items` when it has files and no items (idempotent, `files` kept).
- `section.gallery` — also takes `items` of `shared.slide` (each image with its caption and credit) next to its `images`, and is allowed in an article's and the about page's `blocks` as well as a page's `sections` (#446; `docs/architecture/pages.md`, "Gallery items").
- `shared.image-credit` — who made an image and under which license: `kind` (`photo` | `illustration` | `diagram` | `screenshot`), `author`, `authorUrl`, `source`, `sourceUrl`, `license` (`own-work` | `cc0` | `public-domain` | `cc-by-4.0` | `cc-by-sa-4.0` | `cc-by-nc-4.0` | `unsplash` | `permission` | `other`), `licenseUrl` (for `other`), `modifications`. Also on the article cover as `coverCredit`.

Credits are per use, not per file: the Media Library's own `caption`/`alternativeText` belong to the file and can't take custom fields. Saving an article, the about page or a page fails when a `cc-by-*` credit has no `author` or `sourceUrl`, or a credit URL is not http(s) (`src/utils/image-credit.ts`, checked on drafts too); in a page it is the credit of a `section.gallery` item. The federated article appends the cover's credit line (`formatCreditHtml` in the fediverse plugin).

When seeding or querying dynamic zones, populate the nested `file` (and `credit`, `items`) fields so consumers get real URLs.

## Production upload storage

The local provider stores files under the path set by `UPLOAD_PATH`. On a Docker deployment:

- `UPLOAD_PATH=/app/public/uploads`
- A persistent volume (or bind mount) is mounted at the container's `/app/public/uploads`.

If uploads disappear after a deployment, the volume mount is missing or incorrect.

## Adding a new breakpoint

Edit `config/plugins.ts` under `upload.config.breakpoints`, then restart the server. Existing images are not regenerated automatically — re-upload them or trigger a rebuild of responsive formats.

## Consumer notes

- Consumers receive media objects with `url`, `alternativeText`, `caption`, `width`, `height`, and generated formats (`small`, `medium`, `large`, `xlarge`).
- Always populate media fields and nested `file` fields in dynamic zones.

## Do not

- Use `required: true` on media unless the UI explicitly demands it.
- Commit `public/uploads` to Git — it is excluded by `.gitignore` and `.dockerignore`.
