// The Strapi queries the frontend sends (micelio: `server/lib/constants.ts` and
// the routes under `server/api/`), copied so the field suites call the CMS as the frontend does.
// When micelio changes a query, change it here and re-read the response fields.
// Copied from micelio at commit 50f52a36e655742fb984926ad799c6627a3a2dae
// (`git -C ../micelio rev-parse HEAD`); `tests/frontend-queries.test.ts` compares
// the populate constants with a checkout of micelio when there is one.

const IMAGE = { fields: ['url', 'alternativeText', 'caption', 'width', 'height'] }
const PAGE_MEDIA = { fields: ['url', 'alternativeText', 'width', 'height', 'mime'] }
const SITE_IMAGE = { fields: ['url', 'alternativeText', 'width', 'height'] }
const GROUP = { group: true }
const HERO = { primaryLink: true, secondaryLink: true, media: PAGE_MEDIA }
const FEATURE_GRID = { items: { populate: { icon: PAGE_MEDIA } } }
const MEDIA_SHOWCASE = { media: PAGE_MEDIA, link: true }
const ITEMS = { items: true }
const LOGO_CLOUD = { logos: { populate: { image: PAGE_MEDIA } } }
const TESTIMONIALS = { items: { populate: { avatar: PAGE_MEDIA, logo: PAGE_MEDIA } } }
const PRICING = { plans: { populate: { link: true } } }
const CTA = { primaryLink: true, secondaryLink: true }
const POST_LIST = { category: { fields: ['slug'] }, tag: { fields: ['slug'] } }
const GALLERY = { images: PAGE_MEDIA, items: { populate: { file: PAGE_MEDIA, credit: true } } }
const ZONE_GALLERY = { images: IMAGE, items: { populate: { file: IMAGE, credit: true } } }
const SCENE = { model: PAGE_MEDIA, poster: PAGE_MEDIA }
const TABLE = { columns: true, rows: true }

/** `POST_CARD_POPULATE`: a post of a list. */
export const POST_CARD_POPULATE = {
  cover: IMAGE,
  category: { fields: ['name', 'slug'] },
  author: { fields: ['name'], populate: { avatar: IMAGE } },
  seo: { populate: { metaImage: IMAGE } },
  tags: { fields: ['name', 'slug'] },
}

/** `ARTICLE_POPULATE`: a whole article. */
export const ARTICLE_POPULATE = {
  cover: IMAGE,
  coverCredit: true,
  category: { fields: ['name', 'slug'] },
  author: { fields: ['name'], populate: { avatar: IMAGE } },
  seo: { populate: { metaImage: IMAGE } },
  tags: { fields: ['name', 'slug'] },
  blocks: {
    on: {
      'shared.rich-text': true,
      'shared.quote': true,
      'shared.media': { populate: { file: IMAGE, credit: true } },
      'shared.playground': true,
      'shared.code': true,
      'shared.table': { populate: TABLE },
      'shared.slider': {
        populate: { items: { populate: { file: IMAGE, credit: true } }, files: IMAGE },
      },
      'section.gallery': { populate: ZONE_GALLERY },
    },
  },
  references: true,
  localizations: { fields: ['slug', 'locale', 'publishedAt'] },
}

/** `ABOUT_POPULATE`: the About page and its blocks. */
export const ABOUT_POPULATE = {
  blocks: {
    on: {
      'about.profile': { populate: { facts: true, links: true, photo: IMAGE } },
      'about.statement': true,
      'about.topics': { populate: { topics: true } },
      'about.projects': {
        populate: { projects: { populate: { facts: true, stack: true, links: true } } },
      },
      'about.principles': { populate: { principles: true } },
      'about.open-source': { populate: { guide: true } },
      'about.contact': { populate: { fediverseLink: true, extraLink: true, socials: true } },
      'shared.rich-text': true,
      'shared.quote': true,
      'shared.media': { populate: { file: IMAGE, credit: true } },
      'shared.slider': {
        populate: { items: { populate: { file: IMAGE, credit: true } }, files: IMAGE },
      },
      'section.gallery': { populate: ZONE_GALLERY },
    },
  },
  seo: { populate: { metaImage: IMAGE } },
}

/** `PAGE_POPULATE`: a page and its sections. */
export const PAGE_POPULATE = {
  seo: { populate: { metaImage: PAGE_MEDIA } },
  localizations: { fields: ['slug', 'locale'] },
  sections: {
    on: {
      'section.hero': { populate: { ...HERO, ...GROUP } },
      'section.feature-grid': { populate: { ...FEATURE_GRID, ...GROUP } },
      'section.media-showcase': { populate: { ...MEDIA_SHOWCASE, ...GROUP } },
      'section.stats': { populate: { ...ITEMS, ...GROUP } },
      'section.logo-cloud': { populate: { ...LOGO_CLOUD, ...GROUP } },
      'section.testimonials': { populate: { ...TESTIMONIALS, ...GROUP } },
      'section.pricing': { populate: { ...PRICING, ...GROUP } },
      'section.faq': { populate: { ...ITEMS, ...GROUP } },
      'section.cta': { populate: { ...CTA, ...GROUP } },
      'section.post-list': { populate: { ...POST_LIST, ...GROUP } },
      'section.newsletter': { populate: GROUP },
      'section.rich-text': { populate: '*' },
      'shared.rich-text': true,
      'shared.code': true,
      'shared.table': { populate: TABLE },
      'section.gallery': { populate: { ...GALLERY, ...GROUP } },
      'section.scene': { populate: { ...SCENE, ...GROUP } },
      'section.reusable': { populate: { ...GROUP, reusableBlock: { fields: ['documentId'] } } },
    },
  },
}

/** `SITE_POPULATE`: the site settings. */
export const SITE_POPULATE = {
  author: { fields: ['name', 'url'] },
  logo: SITE_IMAGE,
  favicon: SITE_IMAGE,
  defaultOgImage: SITE_IMAGE,
  socialLinks: true,
  modules: true,
  theme: { populate: '*' },
  homePage: { fields: ['slug'] },
  fediverse: { fields: ['username'] },
}

/** `FEED_POPULATE`: the RSS feed, which reads the cover URL and the category name. */
export const FEED_POPULATE = {
  cover: { fields: ['url'] },
  category: { fields: ['name'] },
}
