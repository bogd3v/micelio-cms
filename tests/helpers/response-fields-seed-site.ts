import {
  SEEDED,
  credit,
  documents,
  link,
  seoOf,
  type Data,
  type SeededImages,
} from './response-fields-seed-base'
import type { SeededArticles } from './response-fields-seed-articles'
import { REUSABLE_BLOCK_UID, SITE_UID } from '@micelio/strapi-plugin-core/strapi-server'
import { defaultSiteRelation } from '../../src/utils/default-site'
import { plantImages, plantSlider } from './retired-gallery'
import { plantRetiredRichText } from './retired-rich-text'
import { adminUsers, pluginService, rowsOf } from './typed-reads'

const ABOUT_UID = 'api::about.about'
const GLOBAL_UID = 'api::global.global'
const PAGE_UID = 'api::page.page'
const SUBSCRIBER_UID = 'api::subscriber.subscriber'
const SUPER_ADMIN = 'strapi-super-admin'
const RETIRED_PLACEHOLDER = 'Retired rich text placeholder'

/** Each page section in a group of its own: the frontend asks every one for its `group`. */
const grouped = (sections: Data[]): Data[] =>
  sections.map((section, index) =>
    String(section.__component).startsWith('section.')
      ? { ...section, group: { groupId: `band-${index}`, tone: 'raised' } }
      : section
  )

/** A published reusable block: it is editorial in the core, so it is published by its transitions. */
async function publishedReusableBlock(): Promise<{ documentId: string }> {
  const block = await documents(REUSABLE_BLOCK_UID).create({
    data: {
      name: 'Fields block',
      site: await defaultSiteRelation(strapi),
      blocks: [{ __component: 'section.cta', title: 'Reused' }],
    },
  })
  const role = (await rowsOf<{ id: number }>('admin::role').findOne({
    where: { code: SUPER_ADMIN },
  }))!
  const admin = await adminUsers().create({
    email: 'fields-reusable@example.test',
    firstname: 'Fields',
    lastname: 'Reusable',
    isActive: true,
    roles: [role.id],
  })
  for (const to of ['in_review', 'published']) {
    await pluginService<{ perform(transition: object): Promise<unknown> }>(
      'micelio',
      'transitions'
    ).perform({
      uid: REUSABLE_BLOCK_UID,
      documentId: block.documentId,
      to,
      actor: { kind: 'user', id: admin.id, roles: [SUPER_ADMIN] },
    })
  }
  return block
}

/** Creates a page with every section, the About page, the global type, the site settings and a subscriber. */
export async function seedSite(
  images: SeededImages,
  articles: SeededArticles
): Promise<{ pageDocumentId: string }> {
  const { cover, avatar, metaImage, slide: sliderFile, poster, model } = images
  const seo = seoOf(metaImage)
  const category = { documentId: articles.categoryDocumentId }
  const tag = { documentId: articles.tagDocumentId }

  const pageImage = (file: number) => file
  const reusable = await publishedReusableBlock()
  const page = await documents(PAGE_UID).create({
    data: {
      title: 'Fields page',
      slug: SEEDED.pageSlug,
      site: await defaultSiteRelation(strapi),
      seo,
      sections: grouped([
        {
          __component: 'section.hero',
          variant: 'split',
          title: 'Hero',
          text: 'Hero text',
          primaryLink: { label: 'Go', url: '/a' },
          secondaryLink: { label: 'Other', url: '/b' },
          media: pageImage(cover),
          background: pageImage(cover),
          height: 'l',
          badge: { text: 'Badge', icon: 'rocket' },
        },
        {
          __component: 'section.feature-grid',
          variant: 'bento',
          title: 'Features',
          text: 'Feature text',
          items: [1, 2, 3].map((n) => ({ icon: avatar, title: `Feature ${n}`, text: 'Text' })),
        },
        {
          __component: 'section.feature-grid',
          title: 'Features with link and badges',
          items: [1, 2, 3].map((n) => ({
            title: `Linked feature ${n}`,
            link: { label: 'Go', url: '/a' },
            badges: [
              { label: 'Badge', icon: 'rocket', url: '/b' },
              { label: 'Mark', customIcon: pageImage(cover) },
            ],
          })),
        },
        {
          __component: 'section.media-showcase',
          variant: 'left',
          title: 'Showcase',
          eyebrow: 'Eyebrow',
          text: 'Showcase **text**',
          bullets: [{ text: 'Point', icon: 'rocket' }],
          media: cover,
          link: { label: 'Go', url: '/a' },
        },
        {
          __component: 'section.stats',
          variant: 'cards',
          title: 'Stats',
          items: [
            { value: '1', label: 'One' },
            { value: '2', label: 'Two' },
          ],
        },
        {
          __component: 'section.logo-cloud',
          variant: 'marquee',
          title: 'Logos',
          treatment: 'monochrome',
          logos: [{ image: avatar, name: 'Logo', url: 'https://example.test/logo' }],
        },
        {
          __component: 'section.testimonials',
          variant: 'grid',
          title: 'Testimonials',
          items: [{ quote: 'Great', author: 'Ben', role: 'Reader', avatar }],
        },
        {
          __component: 'section.testimonials',
          variant: 'single',
          title: 'Testimonials with a source',
          items: [
            {
              quote: 'Great',
              author: 'Ben',
              role: 'Reader',
              avatar,
              sourceUrl: 'https://example.test/review',
              logo: avatar,
              rating: 4,
            },
          ],
        },
        {
          __component: 'section.pricing',
          variant: 'table',
          title: 'Pricing',
          text: 'Pricing text',
          plans: [
            {
              name: 'Basic',
              price: '1',
              period: 'month',
              features: 'a\nb',
              link: { label: 'Buy', url: '/buy' },
              recommended: true,
              featureItems: [{ text: 'a', included: true, icon: 'check' }],
              prices: [{ period: 'month', amount: '1' }],
              currency: 'EUR',
              priceNote: 'from',
              highlightLabel: 'Popular',
            },
          ],
        },
        {
          __component: 'section.faq',
          variant: 'two-columns',
          title: 'FAQ',
          items: [{ question: 'Why?', answer: 'Because.' }],
        },
        {
          __component: 'section.cta',
          variant: 'card',
          title: 'CTA',
          text: 'CTA text',
          media: cover,
          primaryLink: { label: 'Go', url: '/a' },
          secondaryLink: { label: 'Other', url: '/b' },
        },
        {
          __component: 'section.post-list',
          variant: 'list',
          title: 'Posts',
          category: category.documentId,
          count: 3,
        },
        {
          __component: 'section.post-list',
          variant: 'cards',
          title: 'Tagged posts',
          tag: tag.documentId,
          count: 2,
        },
        {
          __component: 'section.newsletter',
          variant: 'card',
          title: 'Newsletter',
          text: 'Join',
          buttonLabel: 'Subscribe',
        },
        // Stored as `section.rich-text` below, as a release before #445 did: the shape stays listed.
        { __component: 'shared.rich-text', body: RETIRED_PLACEHOLDER },
        { __component: 'shared.rich-text', body: 'Shared **prose**' },
        {
          __component: 'shared.code',
          code: 'const a = 1\nconst b = 2',
          language: 'typescript',
          filename: 'a.ts',
          highlight: [2],
          caption: 'Two lines',
        },
        {
          __component: 'shared.table',
          caption: 'Two plans',
          columns: [
            { label: 'Plan', align: 'start' },
            { label: 'Price', align: 'center' },
          ],
          rows: [{ cells: ['Basic', '0'] }, { cells: ['Pro', '10'] }],
          headerColumn: true,
        },
        {
          __component: 'section.gallery',
          variant: 'masonry',
          title: 'Gallery',
          items: [{ file: cover, caption: 'An item', credit }],
        },
        {
          __component: 'section.scene',
          variant: 'inline',
          model,
          poster,
          alt: 'A scene',
          title: 'Scene',
          text: 'Scene text',
        },
        {
          __component: 'section.reusable',
          reusableBlock: reusable.documentId,
        },
      ]),
    },
  })
  await documents(PAGE_UID).publish({ documentId: page.documentId })
  // A save refuses the `images` of a gallery since #446, and the field stays for one release: stored
  // as an old release did, before the Spanish version, which has no sections.
  await plantImages(PAGE_UID, 'sections', page.documentId, 18, [cover])
  await documents(PAGE_UID).update({
    documentId: page.documentId,
    locale: 'es',
    data: { title: 'Página de campos', slug: 'pagina-de-campos' },
  })
  await documents(PAGE_UID).publish({ documentId: page.documentId, locale: 'es' })
  // The Document Service refuses `section.rich-text` since #445, and the component stays in the zone
  // (and in `PAGE_SECTIONS`) for one release: store it in the English versions as an old release did.
  const draft = await (
    strapi.documents(PAGE_UID as never) as unknown as {
      findOne(params: Data): Promise<{ sections: { body?: string }[] }>
    }
  ).findOne({ documentId: page.documentId, locale: 'en', populate: { sections: true } })
  await plantRetiredRichText(
    page.documentId,
    draft.sections.findIndex((section) => section.body === RETIRED_PLACEHOLDER),
    { body: 'Rich **text**' },
    'en'
  )

  const about = await documents(ABOUT_UID).create({
    data: {
      title: 'About',
      seo,
      blocks: [
        {
          __component: 'about.profile',
          eyebrow: 'Eyebrow',
          title: 'Profile',
          lead: 'Lead',
          facts: [{ label: 'Place', value: 'Here', mono: true }],
          links: [link],
          photo: avatar,
          plateLabel: 'Plate',
          plateCoordinates: '1,2',
          caption: 'Caption',
        },
        {
          __component: 'about.statement',
          eyebrow: 'Eyebrow',
          statement: 'Statement',
          body: 'Body',
        },
        {
          __component: 'about.topics',
          eyebrow: 'Eyebrow',
          title: 'Topics',
          intro: 'Intro',
          topics: [{ category: 'ia', title: 'Topic', description: 'Description' }],
          footnoteLabel: 'Note',
          footnote: 'Footnote',
        },
        {
          __component: 'about.projects',
          anchor: 'projects',
          eyebrow: 'Eyebrow',
          title: 'Projects',
          intro: 'Intro',
          projects: [
            {
              eyebrow: 'Eyebrow',
              meta: 'Meta',
              title: 'Project',
              description: 'Description',
              facts: [{ label: 'Year', value: '2026', mono: false }],
              stack: [{ name: 'Vue' }],
              badges: [
                { label: 'Badge', icon: 'rocket', url: '/b' },
                { label: 'Mark', customIcon: cover },
              ],
              links: [link],
              featured: true,
              visual: 'palette',
              visualCaption: 'Visual',
            },
          ],
        },
        {
          __component: 'about.principles',
          eyebrow: 'Eyebrow',
          title: 'Principles',
          principles: [{ title: 'One', text: 'Text' }],
        },
        {
          __component: 'about.open-source',
          eyebrow: 'Eyebrow',
          text: 'Text',
          code: 'npm i',
          guideTitle: 'Guide',
          guide: [{ title: 'Step', text: 'Text' }],
        },
        {
          __component: 'about.contact',
          eyebrow: 'Eyebrow',
          title: 'Contact',
          fediverseLabel: 'Fediverse',
          fediverseHandle: '@a@example.test',
          fediverseLink: link,
          extraLink: link,
          socials: [{ network: 'github', handle: 'ana', url: 'https://example.test/ana' }],
        },
        { __component: 'shared.rich-text', body: 'Rich' },
        { __component: 'shared.quote', title: 'Quote', body: 'Body' },
        { __component: 'shared.media', file: sliderFile, caption: 'Figure', credit },
        {
          __component: 'section.gallery',
          variant: 'slider',
          title: 'Gallery',
          items: [{ file: sliderFile, caption: 'Slide', credit }],
        },
        { __component: 'shared.rich-text', body: 'Retired slider placeholder' },
      ],
    },
  })

  // The same for `shared.slider` and the `images` of a gallery (the last two blocks).
  await plantImages(ABOUT_UID, 'blocks', about.documentId, 10, [cover])
  await plantSlider(ABOUT_UID, about.documentId, 11, {
    items: [{ file: sliderFile, caption: 'Slide', credit }],
    files: [sliderFile],
  })

  await documents(GLOBAL_UID).create({
    data: {
      siteName: 'Fields site',
      siteDescription: 'Description of the site',
      favicon: avatar,
      defaultSeo: seo,
    },
  })

  // The default site holds the settings; `GET /api/site-setting` answers from it.
  const settings = await documents(SITE_UID).findFirst()
  if (!settings) throw new Error('the default site was not created on boot')
  await documents(SITE_UID).update({
    documentId: settings.documentId,
    data: {
      name: 'Fields site',
      description: 'Description',
      tagline: 'Tagline',
      url: 'https://example.test',
      defaultLocale: 'en',
      author: { name: 'Ana Example', url: 'https://example.test/ana' },
      logo: avatar,
      favicon: avatar,
      defaultOgImage: cover,
      socialLinks: [{ network: 'github', url: 'https://example.test/gh' }],
      contactEmail: 'contact@example.test',
      privacyContactEmail: 'privacy@example.test',
      securityContact: 'mailto:security@example.test',
      privacyJurisdiction: 'colombia',
      privacyUpdatedAt: '2026-01-02T00:00:00.000Z',
      supportHandle: 'support',
      timezone: 'UTC',
      addressLocality: 'Example City',
      theme: {
        themeId: 'default',
        themeVersion: '1.0.0',
        themeDigest: `sha256:${'a'.repeat(64)}`,
        defaultMode: 'light',
        accentOverrides: [{ mode: 'light', color: '#336699' }],
        installed: [
          { themeId: 'listed', themeVersion: '1.0.0', themeDigest: `sha256:${'b'.repeat(64)}` },
        ],
        displayFont: 'archivo',
      },
      homePage: page.documentId,
      fediverse: { username: 'fields' },
    },
  })

  await documents(SUBSCRIBER_UID).create({
    data: {
      email: SEEDED.subscriberEmail,
      confirmationToken: 'a'.repeat(64),
      unsubscribeToken: 'b'.repeat(64),
      confirmed: true,
      language: 'en',
    },
  })

  return { pageDocumentId: page.documentId }
}
