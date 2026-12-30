import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { Core, UID } from '@strapi/strapi'
import { SITE_UID } from '@micelio/strapi-plugin-core/strapi-server'
import { ABOUT_UID, ARTICLE_UID, AUTHOR_UID, PAGE_UID } from '../constants/uids'
import { defaultSiteDocumentId, defaultSiteRelation } from '../utils/default-site'
import { frontendBaseUrl } from '../utils/frontend-url'
import { callMethod, isRecord, listOf } from '../utils/shape'
import { fieldOf } from './stored-value'
import {
  DEMO_ABOUT,
  DEMO_ARTICLES,
  DEMO_AUTHOR,
  DEMO_LOCALES,
  DEMO_SHOWCASE_SLUG,
  DEMO_SITE,
  DEMO_SOCIAL_LINKS,
  showcaseSections,
  type DemoLocale,
  type ShowcaseMedia,
} from './demo/content'
import { coverSvg, DEMO_LOGO_SVG, iconSvg, triangleGltf } from './demo/graphics'
import { DEMO_CATEGORIES, DEMO_TAGS } from './demo/taxonomy'

const CATEGORY_UID = 'plugin::micelio.category'
const TAG_UID = 'plugin::micelio.tag'
// Marks that the demo content was written once; afterwards it is the user's.
const MARKER = { type: 'core', name: 'migrations', key: 'demo-seed' }
const VERSION = 1
// `true` and `static` write the same site; `landing` also makes the showcase page the home page.
const DEMO_PROFILES = ['true', 'static', 'landing']
const UPLOAD_SERVICE = "the upload plugin's upload service"
const LOCALES_SERVICE = "the i18n plugin's locales service"

/** `disabled`: not a demo profile; `already-applied`: the marker exists; `skipped-existing-content`: articles exist; `applied`: demo content written. */
export type DemoSeedReport = 'disabled' | 'applied' | 'skipped-existing-content' | 'already-applied'

/** The Document Service calls the seed makes. What it passes as answered stays `unknown`. */
interface Documents {
  create(params: Record<string, unknown>): Promise<unknown>
  update(params: Record<string, unknown>): Promise<unknown>
  findFirst(params?: Record<string, unknown>): Promise<unknown>
}

// The Document Service's generated types require every field; the demo sets
// the ones it needs and lets the defaults fill the rest.
const documents = (strapi: Core.Strapi, uid: UID.ContentType): Documents => strapi.documents(uid)

/** The `documentId` of an entry the Document Service answered. */
const documentIdOf = (entry: unknown, uid: string): unknown => fieldOf(entry, 'documentId', uid)

async function uploadFile(
  strapi: Core.Strapi,
  filename: string,
  content: string,
  mimetype: string,
  caption = ''
): Promise<number> {
  const dir = await mkdtemp(path.join(tmpdir(), 'micelio-demo-'))
  const filepath = path.join(dir, filename)
  try {
    await writeFile(filepath, content)
    const { size } = await stat(filepath)
    const service: unknown = strapi.plugin('upload').service('upload')
    const uploaded = await callMethod(service, 'upload', UPLOAD_SERVICE, {
      files: { filepath, originalFilename: filename, mimetype, size },
      data: { fileInfo: { name: filename, alternativeText: '', caption } },
    })
    const [file] = listOf(uploaded, UPLOAD_SERVICE)
    // File ids are integers, so `Number` gives back what the service answered.
    return Number(fieldOf(file, 'id', UPLOAD_SERVICE))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

const uploadSvg = (strapi: Core.Strapi, name: string, svg: string, caption = '') =>
  uploadFile(strapi, `${name}.svg`, svg, 'image/svg+xml', caption)

/** Makes sure every demo locale exists; the demo is bilingual. */
async function ensureLocales(strapi: Core.Strapi): Promise<void> {
  const locales: unknown = strapi.plugin('i18n').service('locales')
  for (const code of DEMO_LOCALES) {
    if (!(await callMethod(locales, 'findByCode', LOCALES_SERVICE, code))) {
      const name = code === 'es' ? 'Spanish (es)' : 'English (en)'
      await callMethod(locales, 'create', LOCALES_SERVICE, { code, name })
    }
  }
}

/**
 * When `MICELIO_DEMO` is `true`, `static` or `landing`, writes the demo content
 * once (#74): site settings for a fictional site, an author, two categories,
 * three tags, three published articles with generated covers, an About page
 * and a page that uses every section of the catalog (#75), in English and
 * Spanish. `landing` also sets that page as the default site's `homePage` in
 * each language (#84). Any other value leaves the demo disabled. It never
 * touches an instance that already has articles, and a store marker keeps it
 * from running again, so whatever the user changes or deletes afterwards stays
 * that way. Runs after `seedSiteSettings`.
 */
export async function seedDemoContent(strapi: Core.Strapi): Promise<DemoSeedReport> {
  const profile = process.env.MICELIO_DEMO ?? ''
  if (!DEMO_PROFILES.includes(profile)) return 'disabled'
  if (await strapi.store.get(MARKER)) return 'already-applied'
  if ((await strapi.db.query(ARTICLE_UID).count()) > 0) return 'skipped-existing-content'

  await ensureLocales(strapi)
  const [main, ...others] = DEMO_LOCALES
  const forEachLocale = async (fn: (locale: DemoLocale) => Promise<unknown>) => {
    for (const locale of DEMO_LOCALES) await fn(locale)
  }

  // The identity of the demo goes into the default site (the single type `site-setting` is retired).
  const siteDocumentId = await defaultSiteDocumentId(strapi)
  if (siteDocumentId) {
    const logo = await uploadSvg(strapi, 'field-notes-logo', DEMO_LOGO_SVG)
    await forEachLocale((locale) =>
      documents(strapi, SITE_UID).update({
        documentId: siteDocumentId,
        locale,
        data: {
          ...DEMO_SITE[locale],
          // Set rather than left empty: the frontend falls back field by field
          // to its own config for what the site settings leave out.
          author: { name: DEMO_AUTHOR.name, url: `${frontendBaseUrl().replace(/\/+$/, '')}/about` },
          socialLinks: DEMO_SOCIAL_LINKS,
          contactEmail: DEMO_AUTHOR.email,
          privacyContactEmail: DEMO_AUTHOR.email,
          privacyUpdatedAt: new Date().toISOString(),
          logo,
          favicon: logo,
        },
      })
    )
  }

  const author = await documents(strapi, AUTHOR_UID).create({ data: DEMO_AUTHOR })

  // Category and tag belong to a site, and the seed has no request to take it from.
  const site = await defaultSiteRelation(strapi)
  const categoryIds: Record<string, unknown> = {}
  for (const category of DEMO_CATEGORIES) {
    const display = {
      slug: category.slug,
      order: category.order,
      featured: category.featured,
      color: category.color ?? null,
    }
    const created = await documents(strapi, CATEGORY_UID).create({
      locale: main,
      data: { ...display, ...category.text[main], site },
    })
    const documentId = documentIdOf(created, CATEGORY_UID)
    for (const locale of others) {
      await documents(strapi, CATEGORY_UID).update({
        documentId,
        locale,
        // Non-localized, but a new localization is validated with it.
        data: { ...display, ...category.text[locale] },
      })
    }
    categoryIds[category.slug] = documentId
  }

  const tagIds: Record<string, unknown> = {}
  for (const tag of DEMO_TAGS) {
    const created = await documents(strapi, TAG_UID).create({
      locale: main,
      data: { slug: tag.slug, name: tag.name[main], site },
    })
    const documentId = documentIdOf(created, TAG_UID)
    for (const locale of others) {
      await documents(strapi, TAG_UID).update({
        documentId,
        locale,
        data: { slug: tag.slug, name: tag.name[locale] },
      })
    }
    tagIds[tag.slug] = documentId
  }

  for (const article of DEMO_ARTICLES) {
    const cover = await uploadSvg(strapi, article.text[main].slug, coverSvg(article.palette))
    const dataFor = (locale: DemoLocale) => ({
      ...article.text[locale],
      cover,
      author: documentIdOf(author, AUTHOR_UID),
      category: categoryIds[article.category],
      tags: article.tags.map((slug) => tagIds[slug]),
    })
    const created = await documents(strapi, ARTICLE_UID).create({
      locale: main,
      status: 'published',
      data: dataFor(main),
    })
    const documentId = documentIdOf(created, ARTICLE_UID)
    for (const locale of others) {
      await documents(strapi, ARTICLE_UID).update({
        documentId,
        locale,
        status: 'published',
        data: dataFor(locale),
      })
    }
  }

  const about = await documents(strapi, ABOUT_UID).findFirst()
  let aboutId = isRecord(about) ? about.documentId : undefined
  await forEachLocale(async (locale) => {
    const data = {
      title: DEMO_ABOUT[locale].title,
      blocks: [{ __component: 'shared.rich-text', body: DEMO_ABOUT[locale].body }],
    }
    if (aboutId) {
      // Updating a locale the document does not have yet creates that localization.
      await documents(strapi, ABOUT_UID).update({ documentId: aboutId, locale, data })
    } else {
      aboutId = documentIdOf(await documents(strapi, ABOUT_UID).create({ locale, data }), ABOUT_UID)
    }
  })

  const showcaseId = await seedShowcasePage(strapi, String(categoryIds.garden))
  if (profile === 'landing' && siteDocumentId) {
    // `homePage` is localized: each language points at its own version of the page.
    await forEachLocale((locale) =>
      documents(strapi, SITE_UID).update({
        documentId: siteDocumentId,
        locale,
        data: { homePage: showcaseId },
      })
    )
  }

  await strapi.store.set({ ...MARKER, value: { version: VERSION } })
  return 'applied'
}

/** A published page with every section of the catalog, in both languages (#75). */
async function seedShowcasePage(strapi: Core.Strapi, category: string): Promise<unknown> {
  const [main, ...others] = DEMO_LOCALES
  const palettes = DEMO_ARTICLES.map((article) => article.palette)
  const hills = palettes.map(([, hill]) => hill)
  const gallery: number[] = []
  for (const [index, palette] of palettes.entries()) {
    gallery.push(
      await uploadSvg(strapi, `showcase-${index + 1}`, coverSvg(palette), `Season ${index + 1}`)
    )
  }
  /** The icon and the logo of a shape, uploaded in that order. */
  const uploadShape = async (shape: 'circle' | 'square' | 'triangle', fill: string) => ({
    icon: await uploadSvg(strapi, `icon-${shape}`, iconSvg(fill, shape)),
    logo: await uploadSvg(strapi, `logo-${shape}`, iconSvg('#5a5a5a', shape)),
  })
  const circle = await uploadShape('circle', String(hills[0]))
  const square = await uploadShape('square', String(hills[1]))
  const triangle = await uploadShape('triangle', String(hills[2]))
  const media: ShowcaseMedia = {
    hero: Number(gallery[0]),
    icons: [circle.icon, square.icon, triangle.icon],
    logos: [circle.logo, square.logo, triangle.logo],
    gallery,
    poster: Number(gallery[1]),
    model: await uploadFile(strapi, 'triangle.gltf', triangleGltf(), 'model/gltf+json'),
    category,
  }

  const dataFor = (locale: DemoLocale) => ({
    title: locale === 'es' ? 'Muestra de secciones' : 'Section showcase',
    slug: DEMO_SHOWCASE_SLUG[locale],
    sections: showcaseSections(locale, media),
  })
  // A page belongs to a site, and a boot step has no request to take it from.
  const site = await defaultSiteRelation(strapi)
  const created = await documents(strapi, PAGE_UID).create({
    locale: main,
    status: 'published',
    data: { ...dataFor(main), site },
  })
  const documentId = documentIdOf(created, PAGE_UID)
  for (const locale of others) {
    await documents(strapi, PAGE_UID).update({
      documentId,
      locale,
      status: 'published',
      data: dataFor(locale),
    })
  }
  return documentId
}
