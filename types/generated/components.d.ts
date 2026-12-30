import type { Schema, Struct } from '@strapi/strapi'

export interface AboutContact extends Struct.ComponentSchema {
  collectionName: 'components_about_contacts'
  info: {
    description: 'Contact block with the fediverse account, an extra link and social profiles'
    displayName: 'Contact'
    icon: 'paperPlane'
  }
  attributes: {
    extraLink: Schema.Attribute.Component<'about.link', false>
    eyebrow: Schema.Attribute.String
    fediverseHandle: Schema.Attribute.String
    fediverseLabel: Schema.Attribute.String
    fediverseLink: Schema.Attribute.Component<'about.link', false>
    socials: Schema.Attribute.Component<'about.contact-link', true>
    title: Schema.Attribute.String
  }
}

export interface AboutContactLink extends Struct.ComponentSchema {
  collectionName: 'components_about_contact_links'
  info: {
    description: 'A social profile shown in the contact list'
    displayName: 'Contact link'
    icon: 'message'
  }
  attributes: {
    handle: Schema.Attribute.String & Schema.Attribute.Required
    network: Schema.Attribute.String & Schema.Attribute.Required
    url: Schema.Attribute.String & Schema.Attribute.Required
  }
}

export interface AboutFact extends Struct.ComponentSchema {
  collectionName: 'components_about_facts'
  info: {
    description: 'A label and value pair for a field-guide style list'
    displayName: 'Fact'
    icon: 'bulletList'
  }
  attributes: {
    label: Schema.Attribute.String & Schema.Attribute.Required
    mono: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    value: Schema.Attribute.String & Schema.Attribute.Required
  }
}

export interface AboutItem extends Struct.ComponentSchema {
  collectionName: 'components_about_items'
  info: {
    description: 'A short item with an optional title; the text supports inline Markdown links'
    displayName: 'Item'
    icon: 'feather'
  }
  attributes: {
    text: Schema.Attribute.Text & Schema.Attribute.Required
    title: Schema.Attribute.String
  }
}

export interface AboutLink extends Struct.ComponentSchema {
  collectionName: 'components_about_links'
  info: {
    description: 'A labelled link with a button style'
    displayName: 'Link'
    icon: 'link'
  }
  attributes: {
    label: Schema.Attribute.String & Schema.Attribute.Required
    url: Schema.Attribute.String & Schema.Attribute.Required
    variant: Schema.Attribute.Enumeration<['primary', 'secondary', 'text']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'text'>
  }
}

export interface AboutOpenSource extends Struct.ComponentSchema {
  collectionName: 'components_about_open_sources'
  info: {
    description: 'Open source note with a code snippet and a short guide'
    displayName: 'Open source'
    icon: 'github'
  }
  attributes: {
    code: Schema.Attribute.Text
    eyebrow: Schema.Attribute.String
    guide: Schema.Attribute.Component<'about.item', true>
    guideTitle: Schema.Attribute.String
    text: Schema.Attribute.Text
  }
}

export interface AboutPrinciples extends Struct.ComponentSchema {
  collectionName: 'components_about_principle_lists'
  info: {
    description: 'Numbered list of principles'
    displayName: 'Principles'
    icon: 'check'
  }
  attributes: {
    eyebrow: Schema.Attribute.String
    principles: Schema.Attribute.Component<'about.item', true>
    title: Schema.Attribute.String
  }
}

export interface AboutProfile extends Struct.ComponentSchema {
  collectionName: 'components_about_profiles'
  info: {
    description: 'Field card: greeting, key facts, calls to action and the plate with a photo'
    displayName: 'Profile'
    icon: 'user'
  }
  attributes: {
    caption: Schema.Attribute.String
    eyebrow: Schema.Attribute.String
    facts: Schema.Attribute.Component<'about.fact', true>
    lead: Schema.Attribute.Text
    links: Schema.Attribute.Component<'about.link', true>
    photo: Schema.Attribute.Media<'images'>
    plateCoordinates: Schema.Attribute.String
    plateLabel: Schema.Attribute.String
    title: Schema.Attribute.String & Schema.Attribute.Required
  }
}

export interface AboutProject extends Struct.ComponentSchema {
  collectionName: 'components_about_projects'
  info: {
    description: 'A project card; the featured one gets the large layout'
    displayName: 'Project'
    icon: 'code'
  }
  attributes: {
    badges: Schema.Attribute.Component<'shared.badge', true>
    description: Schema.Attribute.Text
    eyebrow: Schema.Attribute.String
    facts: Schema.Attribute.Component<'about.fact', true>
    featured: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    links: Schema.Attribute.Component<'about.link', true>
    meta: Schema.Attribute.String
    stack: Schema.Attribute.Component<'shared.tech-item', true>
    title: Schema.Attribute.String & Schema.Attribute.Required
    visual: Schema.Attribute.Enumeration<['none', 'fediverse', 'palette']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'none'>
    visualCaption: Schema.Attribute.String
  }
}

export interface AboutProjects extends Struct.ComponentSchema {
  collectionName: 'components_about_project_lists'
  info: {
    description: 'Project list with one featured project'
    displayName: 'Projects'
    icon: 'briefcase'
  }
  attributes: {
    anchor: Schema.Attribute.String
    eyebrow: Schema.Attribute.String
    intro: Schema.Attribute.Text
    projects: Schema.Attribute.Component<'about.project', true>
    title: Schema.Attribute.String
  }
}

export interface AboutStatement extends Struct.ComponentSchema {
  collectionName: 'components_about_statements'
  info: {
    description: 'A large statement with supporting text'
    displayName: 'Statement'
    icon: 'quote'
  }
  attributes: {
    body: Schema.Attribute.Text
    eyebrow: Schema.Attribute.String
    statement: Schema.Attribute.Text & Schema.Attribute.Required
  }
}

export interface AboutTopic extends Struct.ComponentSchema {
  collectionName: 'components_about_topics'
  info: {
    description: 'A blog topic with its own description; category is the slug of a category of the site'
    displayName: 'Topic'
    icon: 'layer'
  }
  attributes: {
    category: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 64
        minLength: 1
      }>
    description: Schema.Attribute.Text
    title: Schema.Attribute.String & Schema.Attribute.Required
  }
}

export interface AboutTopics extends Struct.ComponentSchema {
  collectionName: 'components_about_topic_lists'
  info: {
    description: 'The blog topics with a short description each'
    displayName: 'Topics'
    icon: 'grid'
  }
  attributes: {
    eyebrow: Schema.Attribute.String
    footnote: Schema.Attribute.String
    footnoteLabel: Schema.Attribute.String
    intro: Schema.Attribute.Text
    title: Schema.Attribute.String
    topics: Schema.Attribute.Component<'about.topic', true>
  }
}

export interface MicelioEditorialEditorial extends Struct.ComponentSchema {
  collectionName: 'components_micelio_editorial_editorials'
  info: {
    description: 'Where the entry is in the editorial workflow (ADR-0017, section 5). It changes only through a transition'
    displayName: 'Editorial'
    icon: 'check'
  }
  attributes: {
    note: Schema.Attribute.Text &
      Schema.Attribute.Private &
      Schema.Attribute.SetPluginOptions<{
        micelio: {
          export: 'always'
        }
      }> &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 1000
      }>
    publishAt: Schema.Attribute.DateTime
    publishedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'>
    reviewedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'>
    state: Schema.Attribute.Enumeration<['draft', 'in_review', 'scheduled', 'published']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'draft'>
  }
}

export interface MicelioPageVisibility extends Struct.ComponentSchema {
  collectionName: 'components_micelio_page_visibilities'
  info: {
    description: 'Where a page shows up: the navigation menu, the sitemap and feeds, and search engines (the page settings of the builder)'
    displayName: 'Visibility'
    icon: 'eye'
  }
  attributes: {
    inMenu: Schema.Attribute.Boolean & Schema.Attribute.Required & Schema.Attribute.DefaultTo<true>
    inSitemap: Schema.Attribute.Boolean &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<true>
    noindex: Schema.Attribute.Boolean &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<false>
  }
}

export interface MicelioSiteAccentOverride extends Struct.ComponentSchema {
  collectionName: 'components_micelio_site_accent_overrides'
  info: {
    description: "Accent color for one of the theme's modes. The frontend adjusts it if it fails contrast"
    displayName: 'Accent override'
    icon: 'paint'
  }
  attributes: {
    color: Schema.Attribute.String & Schema.Attribute.Required
    mode: Schema.Attribute.String & Schema.Attribute.Required
  }
}

export interface MicelioSiteAuthor extends Struct.ComponentSchema {
  collectionName: 'components_micelio_site_authors'
  info: {
    description: 'Who writes the site'
    displayName: 'Author'
    icon: 'user'
  }
  attributes: {
    name: Schema.Attribute.String & Schema.Attribute.Required
    url: Schema.Attribute.String
  }
}

export interface MicelioSiteFediverse extends Struct.ComponentSchema {
  collectionName: 'components_micelio_site_fediverses'
  info: {
    description: "How the blog's fediverse account looks (name, bio, header). Empty fields use the deprecated FEDIVERSE_ACTOR_* variables, then the site identity"
    displayName: 'Fediverse profile'
    icon: 'globe'
  }
  attributes: {
    discoverable: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>
    displayName: Schema.Attribute.String &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 100
      }>
    header: Schema.Attribute.Media<'images'>
    objectType: Schema.Attribute.Enumeration<['article', 'note']> &
      Schema.Attribute.DefaultTo<'note'>
    sourceUrl: Schema.Attribute.String
    summary: Schema.Attribute.Text &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 500
      }>
    username: Schema.Attribute.String &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 30
      }>
  }
}

export interface MicelioSiteInstalledTheme extends Struct.ComponentSchema {
  collectionName: 'components_micelio_site_installed_themes'
  info: {
    description: 'A data-only theme of the registry the site keeps installed: its id, exact version and package digest (micelio ADR 0009)'
    displayName: 'Installed theme'
    icon: 'brush'
  }
  attributes: {
    themeDigest: Schema.Attribute.String & Schema.Attribute.Required
    themeId: Schema.Attribute.String & Schema.Attribute.Required
    themeVersion: Schema.Attribute.String & Schema.Attribute.Required
  }
}

export interface MicelioSiteModules extends Struct.ComponentSchema {
  collectionName: 'components_micelio_site_modules'
  info: {
    description: 'Features the frontend turns on. All of them are on unless turned off here'
    displayName: 'Modules'
    icon: 'puzzle'
  }
  attributes: {
    accounts: Schema.Attribute.Boolean &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<true>
    comments: Schema.Attribute.Boolean &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<true>
    drafts: Schema.Attribute.Boolean & Schema.Attribute.Required & Schema.Attribute.DefaultTo<true>
    fediverse: Schema.Attribute.Boolean &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<true>
    newsletter: Schema.Attribute.Boolean &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<true>
    search: Schema.Attribute.Boolean & Schema.Attribute.Required & Schema.Attribute.DefaultTo<true>
    support: Schema.Attribute.Boolean & Schema.Attribute.Required & Schema.Attribute.DefaultTo<true>
  }
}

export interface MicelioSiteSocialLink extends Struct.ComponentSchema {
  collectionName: 'components_micelio_site_social_links'
  info: {
    description: 'A profile of the site on another network'
    displayName: 'Social link'
    icon: 'link'
  }
  attributes: {
    network: Schema.Attribute.Enumeration<
      ['github', 'gitlab', 'codeberg', 'linkedin', 'mastodon', 'bluesky', 'x', 'website']
    > &
      Schema.Attribute.Required
    url: Schema.Attribute.String & Schema.Attribute.Required
  }
}

export interface MicelioSiteTheme extends Struct.ComponentSchema {
  collectionName: 'components_micelio_site_themes'
  info: {
    description: 'Installed theme and its bounded overrides (micelio ADR 0005). Empty fields use the theme as it is'
    displayName: 'Theme'
    icon: 'brush'
  }
  attributes: {
    accentOverrides: Schema.Attribute.Component<'micelio-site.accent-override', true>
    defaultMode: Schema.Attribute.String
    displayFont: Schema.Attribute.Enumeration<
      ['archivo', 'fraunces', 'bricolage-grotesque', 'newsreader', 'space-grotesk']
    >
    installed: Schema.Attribute.Component<'micelio-site.installed-theme', true> &
      Schema.Attribute.SetMinMax<
        {
          max: 8
        },
        number
      >
    themeDigest: Schema.Attribute.String &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 128
      }>
    themeId: Schema.Attribute.String & Schema.Attribute.CustomField<'global::theme-picker'>
    themeVersion: Schema.Attribute.String &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 128
      }>
  }
}

export interface SectionCta extends Struct.ComponentSchema {
  collectionName: 'components_section_ctas'
  info: {
    description: 'A call to action'
    displayName: 'Call to action'
    icon: 'rocket'
  }
  attributes: {
    align: Schema.Attribute.Enumeration<['start', 'center']> & Schema.Attribute.DefaultTo<'start'>
    anchor: Schema.Attribute.String
    blockId: Schema.Attribute.String
    eyebrow: Schema.Attribute.String
    group: Schema.Attribute.Component<'section.group', false>
    iconStyle: Schema.Attribute.Enumeration<['outline', 'filled']> &
      Schema.Attribute.DefaultTo<'outline'>
    media: Schema.Attribute.Media<'images'>
    primaryLink: Schema.Attribute.Component<'section.link', false>
    secondaryLink: Schema.Attribute.Component<'section.link', false>
    text: Schema.Attribute.Text
    title: Schema.Attribute.String & Schema.Attribute.Required
    tone: Schema.Attribute.Enumeration<['default', 'raised', 'accent']> &
      Schema.Attribute.DefaultTo<'default'>
    variant: Schema.Attribute.Enumeration<['banner', 'card']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'banner'>
  }
}

export interface SectionFaq extends Struct.ComponentSchema {
  collectionName: 'components_section_faqs'
  info: {
    description: 'Questions and answers, rendered with native <details>'
    displayName: 'FAQ'
    icon: 'question'
  }
  attributes: {
    align: Schema.Attribute.Enumeration<['start', 'center']> & Schema.Attribute.DefaultTo<'start'>
    anchor: Schema.Attribute.String
    blockId: Schema.Attribute.String
    eyebrow: Schema.Attribute.String
    group: Schema.Attribute.Component<'section.group', false>
    items: Schema.Attribute.Component<'section.faq-item', true> &
      Schema.Attribute.SetMinMax<
        {
          min: 1
        },
        number
      >
    title: Schema.Attribute.String
    tone: Schema.Attribute.Enumeration<['default', 'raised', 'accent']> &
      Schema.Attribute.DefaultTo<'default'>
    variant: Schema.Attribute.Enumeration<['list', 'two-columns']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'list'>
  }
}

export interface SectionFaqItem extends Struct.ComponentSchema {
  collectionName: 'components_section_faq_items'
  info: {
    description: 'A question and its answer'
    displayName: 'Question'
    icon: 'question'
  }
  attributes: {
    answer: Schema.Attribute.RichText & Schema.Attribute.Required
    defaultOpen: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    itemId: Schema.Attribute.String
    question: Schema.Attribute.String & Schema.Attribute.Required
  }
}

export interface SectionFeatureGrid extends Struct.ComponentSchema {
  collectionName: 'components_section_feature_grids'
  info: {
    description: 'Three to six features with icon, title and text'
    displayName: 'Feature grid'
    icon: 'grid'
  }
  attributes: {
    align: Schema.Attribute.Enumeration<['start', 'center']> & Schema.Attribute.DefaultTo<'start'>
    anchor: Schema.Attribute.String
    blockId: Schema.Attribute.String
    eyebrow: Schema.Attribute.String
    group: Schema.Attribute.Component<'section.group', false>
    items: Schema.Attribute.Component<'section.feature-item', true> &
      Schema.Attribute.SetMinMax<
        {
          max: 6
          min: 3
        },
        number
      >
    text: Schema.Attribute.Text
    title: Schema.Attribute.String
    tone: Schema.Attribute.Enumeration<['default', 'raised', 'accent']> &
      Schema.Attribute.DefaultTo<'default'>
    variant: Schema.Attribute.Enumeration<['grid', 'list', 'bento']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'grid'>
  }
}

export interface SectionFeatureItem extends Struct.ComponentSchema {
  collectionName: 'components_section_feature_items'
  info: {
    description: 'One feature of a feature grid'
    displayName: 'Feature'
    icon: 'star'
  }
  attributes: {
    badges: Schema.Attribute.Component<'shared.badge', true>
    icon: Schema.Attribute.Media<'images'>
    itemId: Schema.Attribute.String
    link: Schema.Attribute.Component<'section.link', false>
    text: Schema.Attribute.Text
    title: Schema.Attribute.String & Schema.Attribute.Required
  }
}

export interface SectionGallery extends Struct.ComponentSchema {
  collectionName: 'components_section_galleries'
  info: {
    description: 'Images, each with its own caption and credit'
    displayName: 'Gallery'
    icon: 'images'
  }
  attributes: {
    align: Schema.Attribute.Enumeration<['start', 'center']> & Schema.Attribute.DefaultTo<'start'>
    anchor: Schema.Attribute.String
    blockId: Schema.Attribute.String
    eyebrow: Schema.Attribute.String
    group: Schema.Attribute.Component<'section.group', false>
    images: Schema.Attribute.Media<'images', true>
    items: Schema.Attribute.Component<'shared.slide', true> & Schema.Attribute.Required
    title: Schema.Attribute.String
    tone: Schema.Attribute.Enumeration<['default', 'raised', 'accent']> &
      Schema.Attribute.DefaultTo<'default'>
    variant: Schema.Attribute.Enumeration<['grid', 'masonry', 'slider']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'grid'>
  }
}

export interface SectionGroup extends Struct.ComponentSchema {
  collectionName: 'components_section_groups'
  info: {
    description: 'The group of a page section: consecutive sections that share a groupId form one band on the surface of its tone (ADR-0022, section 2)'
    displayName: 'Group'
    icon: 'layer'
  }
  attributes: {
    groupId: Schema.Attribute.String & Schema.Attribute.Required
    tone: Schema.Attribute.Enumeration<['default', 'raised', 'accent']> & Schema.Attribute.Required
  }
}

export interface SectionHero extends Struct.ComponentSchema {
  collectionName: 'components_section_heroes'
  info: {
    description: 'Opening section: title, text, calls to action, media and background'
    displayName: 'Hero'
    icon: 'landscape'
  }
  attributes: {
    align: Schema.Attribute.Enumeration<['start', 'center']> & Schema.Attribute.DefaultTo<'start'>
    anchor: Schema.Attribute.String
    background: Schema.Attribute.Media<'images' | 'videos'>
    badge: Schema.Attribute.Component<'section.hero-badge', false>
    blockId: Schema.Attribute.String
    eyebrow: Schema.Attribute.String
    group: Schema.Attribute.Component<'section.group', false>
    height: Schema.Attribute.Enumeration<['s', 'm', 'l', 'full']> & Schema.Attribute.DefaultTo<'m'>
    iconStyle: Schema.Attribute.Enumeration<['outline', 'filled']> &
      Schema.Attribute.DefaultTo<'outline'>
    media: Schema.Attribute.Media<'images' | 'videos'>
    primaryLink: Schema.Attribute.Component<'section.link', false>
    secondaryLink: Schema.Attribute.Component<'section.link', false>
    text: Schema.Attribute.Text
    title: Schema.Attribute.String & Schema.Attribute.Required
    tone: Schema.Attribute.Enumeration<['default', 'raised', 'accent']> &
      Schema.Attribute.DefaultTo<'default'>
    variant: Schema.Attribute.Enumeration<['centered', 'split', 'full-bleed']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'centered'>
  }
}

export interface SectionHeroBadge extends Struct.ComponentSchema {
  collectionName: 'components_section_hero_badges'
  info: {
    description: "A short label above the hero's title, with an optional icon; it renders only with a text"
    displayName: 'Hero badge'
    icon: 'priceTag'
  }
  attributes: {
    icon: Schema.Attribute.String & Schema.Attribute.CustomField<'plugin::micelio.icon'>
    text: Schema.Attribute.String
  }
}

export interface SectionLink extends Struct.ComponentSchema {
  collectionName: 'components_section_links'
  info: {
    description: 'A labeled link: http(s), mailto: or a path on the site'
    displayName: 'Link'
    icon: 'link'
  }
  attributes: {
    download: Schema.Attribute.Boolean
    external: Schema.Attribute.Boolean
    icon: Schema.Attribute.String & Schema.Attribute.CustomField<'plugin::micelio.icon'>
    iconPosition: Schema.Attribute.Enumeration<['start', 'end', 'only']> &
      Schema.Attribute.DefaultTo<'start'>
    label: Schema.Attribute.String & Schema.Attribute.Required
    url: Schema.Attribute.String & Schema.Attribute.Required
  }
}

export interface SectionLogo extends Struct.ComponentSchema {
  collectionName: 'components_section_logos'
  info: {
    description: 'A logo with its name and an optional link'
    displayName: 'Logo'
    icon: 'picture'
  }
  attributes: {
    image: Schema.Attribute.Media<'images'> & Schema.Attribute.Required
    itemId: Schema.Attribute.String
    name: Schema.Attribute.String & Schema.Attribute.Required
    url: Schema.Attribute.String
  }
}

export interface SectionLogoCloud extends Struct.ComponentSchema {
  collectionName: 'components_section_logo_clouds'
  info: {
    description: 'Logos with links'
    displayName: 'Logo cloud'
    icon: 'apps'
  }
  attributes: {
    align: Schema.Attribute.Enumeration<['start', 'center']> & Schema.Attribute.DefaultTo<'start'>
    anchor: Schema.Attribute.String
    blockId: Schema.Attribute.String
    eyebrow: Schema.Attribute.String
    group: Schema.Attribute.Component<'section.group', false>
    logos: Schema.Attribute.Component<'section.logo', true> &
      Schema.Attribute.SetMinMax<
        {
          min: 1
        },
        number
      >
    title: Schema.Attribute.String
    tone: Schema.Attribute.Enumeration<['default', 'raised', 'accent']> &
      Schema.Attribute.DefaultTo<'default'>
    treatment: Schema.Attribute.Enumeration<['original', 'monochrome']> &
      Schema.Attribute.DefaultTo<'original'>
    variant: Schema.Attribute.Enumeration<['row', 'marquee']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'row'>
  }
}

export interface SectionMediaBullet extends Struct.ComponentSchema {
  collectionName: 'components_section_media_bullets'
  info: {
    description: 'One point of a media showcase'
    displayName: 'Media bullet'
    icon: 'bulletList'
  }
  attributes: {
    icon: Schema.Attribute.String & Schema.Attribute.CustomField<'plugin::micelio.icon'>
    itemId: Schema.Attribute.String
    text: Schema.Attribute.String & Schema.Attribute.Required
  }
}

export interface SectionMediaShowcase extends Struct.ComponentSchema {
  collectionName: 'components_section_media_showcases'
  info: {
    description: 'An image or video with text'
    displayName: 'Media showcase'
    icon: 'picture'
  }
  attributes: {
    align: Schema.Attribute.Enumeration<['start', 'center']> & Schema.Attribute.DefaultTo<'start'>
    blockId: Schema.Attribute.String
    bullets: Schema.Attribute.Component<'section.media-bullet', true>
    eyebrow: Schema.Attribute.String
    group: Schema.Attribute.Component<'section.group', false>
    iconStyle: Schema.Attribute.Enumeration<['outline', 'filled']> &
      Schema.Attribute.DefaultTo<'outline'>
    link: Schema.Attribute.Component<'section.link', false>
    media: Schema.Attribute.Media<'images' | 'videos'> & Schema.Attribute.Required
    text: Schema.Attribute.RichText
    title: Schema.Attribute.String
    tone: Schema.Attribute.Enumeration<['default', 'raised', 'accent']> &
      Schema.Attribute.DefaultTo<'default'>
    variant: Schema.Attribute.Enumeration<['left', 'right', 'stacked']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'left'>
  }
}

export interface SectionNewsletter extends Struct.ComponentSchema {
  collectionName: 'components_section_newsletters'
  info: {
    description: 'Subscription form; where it posts is set in the frontend'
    displayName: 'Newsletter'
    icon: 'message'
  }
  attributes: {
    align: Schema.Attribute.Enumeration<['start', 'center']> & Schema.Attribute.DefaultTo<'start'>
    anchor: Schema.Attribute.String
    blockId: Schema.Attribute.String
    buttonLabel: Schema.Attribute.String
    consentText: Schema.Attribute.Text
    eyebrow: Schema.Attribute.String
    group: Schema.Attribute.Component<'section.group', false>
    placeholder: Schema.Attribute.String
    successMessage: Schema.Attribute.String
    text: Schema.Attribute.Text
    title: Schema.Attribute.String
    tone: Schema.Attribute.Enumeration<['default', 'raised', 'accent']> &
      Schema.Attribute.DefaultTo<'default'>
    variant: Schema.Attribute.Enumeration<['inline', 'card']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'inline'>
  }
}

export interface SectionPlan extends Struct.ComponentSchema {
  collectionName: 'components_section_plans'
  info: {
    description: 'A pricing plan'
    displayName: 'Plan'
    icon: 'priceTag'
  }
  attributes: {
    currency: Schema.Attribute.String
    featureItems: Schema.Attribute.Component<'section.plan-feature', true>
    features: Schema.Attribute.Text
    highlightLabel: Schema.Attribute.String
    itemId: Schema.Attribute.String
    link: Schema.Attribute.Component<'section.link', false>
    name: Schema.Attribute.String & Schema.Attribute.Required
    period: Schema.Attribute.String
    price: Schema.Attribute.String & Schema.Attribute.Required
    priceNote: Schema.Attribute.String
    prices: Schema.Attribute.Component<'section.plan-price', true>
    recommended: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
  }
}

export interface SectionPlanFeature extends Struct.ComponentSchema {
  collectionName: 'components_section_plan_features'
  info: {
    description: 'One feature of a pricing plan, included in it or not'
    displayName: 'Plan feature'
    icon: 'check'
  }
  attributes: {
    icon: Schema.Attribute.String & Schema.Attribute.CustomField<'plugin::micelio.icon'>
    included: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>
    itemId: Schema.Attribute.String
    text: Schema.Attribute.String & Schema.Attribute.Required
  }
}

export interface SectionPlanPrice extends Struct.ComponentSchema {
  collectionName: 'components_section_plan_prices'
  info: {
    description: 'The price of a pricing plan for one billing period'
    displayName: 'Plan price'
    icon: 'priceTag'
  }
  attributes: {
    amount: Schema.Attribute.String & Schema.Attribute.Required
    period: Schema.Attribute.Enumeration<['month', 'year', 'once']> & Schema.Attribute.Required
  }
}

export interface SectionPostList extends Struct.ComponentSchema {
  collectionName: 'components_section_post_lists'
  info: {
    description: 'Latest articles, of a category or a tag'
    displayName: 'Post list'
    icon: 'bulletList'
  }
  attributes: {
    align: Schema.Attribute.Enumeration<['start', 'center']> & Schema.Attribute.DefaultTo<'start'>
    anchor: Schema.Attribute.String
    blockId: Schema.Attribute.String
    category: Schema.Attribute.Relation<'oneToOne', 'plugin::micelio.category'>
    count: Schema.Attribute.Integer &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMax<
        {
          max: 12
          min: 1
        },
        number
      > &
      Schema.Attribute.DefaultTo<3>
    eyebrow: Schema.Attribute.String
    group: Schema.Attribute.Component<'section.group', false>
    showExcerpt: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>
    sort: Schema.Attribute.Enumeration<['newest', 'oldest', 'alphabetical']> &
      Schema.Attribute.DefaultTo<'newest'>
    tag: Schema.Attribute.Relation<'oneToOne', 'plugin::micelio.tag'>
    title: Schema.Attribute.String
    tone: Schema.Attribute.Enumeration<['default', 'raised', 'accent']> &
      Schema.Attribute.DefaultTo<'default'>
    variant: Schema.Attribute.Enumeration<['cards', 'list', 'featured']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'cards'>
  }
}

export interface SectionPricing extends Struct.ComponentSchema {
  collectionName: 'components_section_pricings'
  info: {
    description: 'Plans with price and features'
    displayName: 'Pricing'
    icon: 'priceTag'
  }
  attributes: {
    align: Schema.Attribute.Enumeration<['start', 'center']> & Schema.Attribute.DefaultTo<'start'>
    anchor: Schema.Attribute.String
    blockId: Schema.Attribute.String
    eyebrow: Schema.Attribute.String
    group: Schema.Attribute.Component<'section.group', false>
    iconStyle: Schema.Attribute.Enumeration<['outline', 'filled']> &
      Schema.Attribute.DefaultTo<'outline'>
    plans: Schema.Attribute.Component<'section.plan', true> &
      Schema.Attribute.SetMinMax<
        {
          min: 1
        },
        number
      >
    text: Schema.Attribute.Text
    title: Schema.Attribute.String
    tone: Schema.Attribute.Enumeration<['default', 'raised', 'accent']> &
      Schema.Attribute.DefaultTo<'default'>
    variant: Schema.Attribute.Enumeration<['cards', 'table']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'cards'>
  }
}

export interface SectionReusable extends Struct.ComponentSchema {
  collectionName: 'components_section_reusables'
  info: {
    description: 'A reference to a reusable block of the site (ADR-0022, section 1)'
    displayName: 'Reusable'
    icon: 'link'
  }
  attributes: {
    blockId: Schema.Attribute.String
    group: Schema.Attribute.Component<'section.group', false>
    reusableBlock: Schema.Attribute.Relation<'oneToOne', 'plugin::micelio.reusable-block'>
  }
}

export interface SectionRichText extends Struct.ComponentSchema {
  collectionName: 'components_section_rich_texts'
  info: {
    description: 'Retired: its content moved to prose, the shared Rich text block. A save that sends it is refused.'
    displayName: 'Rich text (retired: use shared Rich text)'
    icon: 'feather'
  }
  attributes: {
    align: Schema.Attribute.Enumeration<['start', 'center']> & Schema.Attribute.DefaultTo<'start'>
    blockId: Schema.Attribute.String
    body: Schema.Attribute.RichText & Schema.Attribute.Required
    tone: Schema.Attribute.Enumeration<['default', 'raised', 'accent']> &
      Schema.Attribute.DefaultTo<'default'>
  }
}

export interface SectionScene extends Struct.ComponentSchema {
  collectionName: 'components_section_scenes'
  info: {
    description: '3D scene (heavy island): a glTF model with a required poster and alt text'
    displayName: 'Scene'
    icon: 'globe'
  }
  attributes: {
    align: Schema.Attribute.Enumeration<['start', 'center']> & Schema.Attribute.DefaultTo<'start'>
    alt: Schema.Attribute.String & Schema.Attribute.Required
    anchor: Schema.Attribute.String
    blockId: Schema.Attribute.String
    eyebrow: Schema.Attribute.String
    group: Schema.Attribute.Component<'section.group', false>
    model: Schema.Attribute.Media<'files'> & Schema.Attribute.Required
    poster: Schema.Attribute.Media<'images'> & Schema.Attribute.Required
    text: Schema.Attribute.Text
    title: Schema.Attribute.String
    tone: Schema.Attribute.Enumeration<['default', 'raised', 'accent']> &
      Schema.Attribute.DefaultTo<'default'>
    variant: Schema.Attribute.Enumeration<['background', 'inline']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'background'>
  }
}

export interface SectionStat extends Struct.ComponentSchema {
  collectionName: 'components_section_stat_items'
  info: {
    description: 'A figure with its label'
    displayName: 'Stat'
    icon: 'chartPie'
  }
  attributes: {
    itemId: Schema.Attribute.String
    label: Schema.Attribute.String & Schema.Attribute.Required
    value: Schema.Attribute.String & Schema.Attribute.Required
  }
}

export interface SectionStats extends Struct.ComponentSchema {
  collectionName: 'components_section_stats'
  info: {
    description: 'Two to four figures with their labels'
    displayName: 'Stats'
    icon: 'chartBubble'
  }
  attributes: {
    align: Schema.Attribute.Enumeration<['start', 'center']> & Schema.Attribute.DefaultTo<'start'>
    anchor: Schema.Attribute.String
    blockId: Schema.Attribute.String
    eyebrow: Schema.Attribute.String
    group: Schema.Attribute.Component<'section.group', false>
    items: Schema.Attribute.Component<'section.stat', true> &
      Schema.Attribute.SetMinMax<
        {
          max: 4
          min: 2
        },
        number
      >
    title: Schema.Attribute.String
    tone: Schema.Attribute.Enumeration<['default', 'raised', 'accent']> &
      Schema.Attribute.DefaultTo<'default'>
    variant: Schema.Attribute.Enumeration<['row', 'cards']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'row'>
  }
}

export interface SectionTestimonial extends Struct.ComponentSchema {
  collectionName: 'components_section_testimonial_items'
  info: {
    description: 'A quote and who said it'
    displayName: 'Testimonial'
    icon: 'quote'
  }
  attributes: {
    author: Schema.Attribute.String & Schema.Attribute.Required
    avatar: Schema.Attribute.Media<'images'>
    itemId: Schema.Attribute.String
    logo: Schema.Attribute.Media<'images'>
    quote: Schema.Attribute.Text & Schema.Attribute.Required
    rating: Schema.Attribute.Integer &
      Schema.Attribute.SetMinMax<
        {
          max: 5
          min: 1
        },
        number
      >
    role: Schema.Attribute.String
    sourceUrl: Schema.Attribute.String
  }
}

export interface SectionTestimonials extends Struct.ComponentSchema {
  collectionName: 'components_section_testimonials'
  info: {
    description: 'Quotes with their authors'
    displayName: 'Testimonials'
    icon: 'discuss'
  }
  attributes: {
    align: Schema.Attribute.Enumeration<['start', 'center']> & Schema.Attribute.DefaultTo<'start'>
    anchor: Schema.Attribute.String
    blockId: Schema.Attribute.String
    eyebrow: Schema.Attribute.String
    group: Schema.Attribute.Component<'section.group', false>
    items: Schema.Attribute.Component<'section.testimonial', true> &
      Schema.Attribute.SetMinMax<
        {
          min: 1
        },
        number
      >
    title: Schema.Attribute.String
    tone: Schema.Attribute.Enumeration<['default', 'raised', 'accent']> &
      Schema.Attribute.DefaultTo<'default'>
    variant: Schema.Attribute.Enumeration<['single', 'grid']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'single'>
  }
}

export interface SharedBadge extends Struct.ComponentSchema {
  collectionName: 'components_shared_badges'
  info: {
    description: "A short label with an optional link and an icon of the catalogue or a brand's own mark, not both"
    displayName: 'Badge'
    icon: 'priceTag'
  }
  attributes: {
    customIcon: Schema.Attribute.Media<'images'>
    icon: Schema.Attribute.String & Schema.Attribute.CustomField<'plugin::micelio.icon'>
    label: Schema.Attribute.String & Schema.Attribute.Required
    url: Schema.Attribute.String
  }
}

export interface SharedCallout extends Struct.ComponentSchema {
  collectionName: 'components_shared_callouts'
  info: {
    description: 'A note, tip or warning that stands out from the text: its kind, an optional title and icon, and Markdown without headings'
    displayName: 'Callout'
    icon: 'information'
  }
  attributes: {
    blockId: Schema.Attribute.String
    body: Schema.Attribute.RichText & Schema.Attribute.Required
    icon: Schema.Attribute.String & Schema.Attribute.CustomField<'plugin::micelio.icon'>
    iconStyle: Schema.Attribute.Enumeration<['outline', 'filled']> &
      Schema.Attribute.DefaultTo<'outline'>
    kind: Schema.Attribute.Enumeration<['note', 'tip', 'warning', 'danger']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'note'>
    title: Schema.Attribute.String
  }
}

export interface SharedChangelog extends Struct.ComponentSchema {
  collectionName: 'components_shared_changelogs'
  info: {
    description: 'Release notes: one entry per version, with its date and what changed'
    displayName: 'Changelog'
    icon: 'clock'
  }
  attributes: {
    blockId: Schema.Attribute.String
    entries: Schema.Attribute.Component<'shared.changelog-entry', true> &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMax<
        {
          min: 1
        },
        number
      >
  }
}

export interface SharedChangelogEntry extends Struct.ComponentSchema {
  collectionName: 'components_shared_changelog_entries'
  info: {
    description: 'One version: its number and date, an optional title, its notes in Markdown without headings, and its tags'
    displayName: 'Changelog entry'
    icon: 'file'
  }
  attributes: {
    body: Schema.Attribute.RichText
    date: Schema.Attribute.Date & Schema.Attribute.Required
    itemId: Schema.Attribute.String
    tags: Schema.Attribute.Component<'shared.changelog-tag', true>
    title: Schema.Attribute.String
    version: Schema.Attribute.String & Schema.Attribute.Required
  }
}

export interface SharedChangelogTag extends Struct.ComponentSchema {
  collectionName: 'components_shared_changelog_tags'
  info: {
    description: 'A kind of change a version brings; add each kind once'
    displayName: 'Changelog tag'
    icon: 'priceTag'
  }
  attributes: {
    value: Schema.Attribute.Enumeration<['added', 'changed', 'fixed', 'removed', 'security']> &
      Schema.Attribute.Required
  }
}

export interface SharedCode extends Struct.ComponentSchema {
  collectionName: 'components_shared_codes'
  info: {
    description: 'Code shown with its file name, highlighted lines and a caption, highlighted on the server'
    displayName: 'Code'
    icon: 'code'
  }
  attributes: {
    blockId: Schema.Attribute.String
    caption: Schema.Attribute.Text
    code: Schema.Attribute.Text
    filename: Schema.Attribute.String
    highlight: Schema.Attribute.JSON
    language: Schema.Attribute.Enumeration<
      [
        'bash',
        'shell',
        'javascript',
        'typescript',
        'json',
        'yaml',
        'xml',
        'css',
        'python',
        'sql',
        'diff',
        'dockerfile',
        'ini',
        'markdown',
      ]
    >
  }
}

export interface SharedComparison extends Struct.ComponentSchema {
  collectionName: 'components_shared_comparisons'
  info: {
    description: 'Options side by side: one column per option, one row per feature'
    displayName: 'Comparison'
    icon: 'grid'
  }
  attributes: {
    blockId: Schema.Attribute.String
    columns: Schema.Attribute.Component<'shared.comparison-column', true> &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMax<
        {
          min: 1
        },
        number
      >
    rows: Schema.Attribute.Component<'shared.comparison-row', true> &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMax<
        {
          min: 1
        },
        number
      >
    variant: Schema.Attribute.Enumeration<['table', 'cards']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'table'>
  }
}

export interface SharedComparisonCell extends Struct.ComponentSchema {
  collectionName: 'components_shared_comparison_cells'
  info: {
    description: 'What an option has of a feature: yes, no, partial, or the short text written in text'
    displayName: 'Comparison cell'
    icon: 'check'
  }
  attributes: {
    text: Schema.Attribute.String
    value: Schema.Attribute.Enumeration<['yes', 'no', 'partial', 'text']> &
      Schema.Attribute.Required
  }
}

export interface SharedComparisonColumn extends Struct.ComponentSchema {
  collectionName: 'components_shared_comparison_columns'
  info: {
    description: 'An option of a comparison: its name, and whether it stands out'
    displayName: 'Comparison column'
    icon: 'grid'
  }
  attributes: {
    highlighted: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    itemId: Schema.Attribute.String
    label: Schema.Attribute.String & Schema.Attribute.Required
  }
}

export interface SharedComparisonRow extends Struct.ComponentSchema {
  collectionName: 'components_shared_comparison_rows'
  info: {
    description: 'A feature of a comparison, with one cell per column, in the order of the columns'
    displayName: 'Comparison row'
    icon: 'grid'
  }
  attributes: {
    cells: Schema.Attribute.Component<'shared.comparison-cell', true> &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMax<
        {
          min: 1
        },
        number
      >
    feature: Schema.Attribute.String & Schema.Attribute.Required
    itemId: Schema.Attribute.String
  }
}

export interface SharedImageCredit extends Struct.ComponentSchema {
  collectionName: 'components_shared_image_credits'
  info: {
    description: 'Who made an image, where it comes from and under which license'
    displayName: 'Image credit'
    icon: 'picture'
  }
  attributes: {
    author: Schema.Attribute.String
    authorUrl: Schema.Attribute.String
    kind: Schema.Attribute.Enumeration<['photo', 'illustration', 'diagram', 'screenshot']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'photo'>
    license: Schema.Attribute.Enumeration<
      [
        'own-work',
        'cc0',
        'public-domain',
        'cc-by-4.0',
        'cc-by-sa-4.0',
        'cc-by-nc-4.0',
        'unsplash',
        'permission',
        'other',
      ]
    > &
      Schema.Attribute.Required
    licenseUrl: Schema.Attribute.String
    modifications: Schema.Attribute.String
    source: Schema.Attribute.String
    sourceUrl: Schema.Attribute.String
  }
}

export interface SharedMedia extends Struct.ComponentSchema {
  collectionName: 'components_shared_media'
  info: {
    displayName: 'Media'
    icon: 'file-video'
  }
  attributes: {
    blockId: Schema.Attribute.String
    caption: Schema.Attribute.Text
    credit: Schema.Attribute.Component<'shared.image-credit', false>
    file: Schema.Attribute.Media<'images' | 'files' | 'videos'>
  }
}

export interface SharedMetaSocial extends Struct.ComponentSchema {
  collectionName: 'components_shared_meta_socials'
  info: {
    description: ''
    displayName: 'metaSocial'
    icon: 'project-diagram'
  }
  attributes: {
    description: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 200
      }>
    image: Schema.Attribute.Media<'images' | 'files' | 'videos'>
    socialNetwork: Schema.Attribute.Enumeration<['Facebook', 'Twitter']> & Schema.Attribute.Required
    title: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 70
      }>
  }
}

export interface SharedPlayground extends Struct.ComponentSchema {
  collectionName: 'components_shared_playgrounds'
  info: {
    description: 'Code the reader can run in the browser, with the output shown before running it'
    displayName: 'Playground'
    icon: 'code'
  }
  attributes: {
    blockId: Schema.Attribute.String
    caption: Schema.Attribute.Text
    code: Schema.Attribute.Text &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 5000
      }>
    expectedOutput: Schema.Attribute.Text &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 5000
      }>
    runtime: Schema.Attribute.Enumeration<['python', 'sql', 'javascript']> &
      Schema.Attribute.Required
    setup: Schema.Attribute.Text &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 20000
      }>
  }
}

export interface SharedQuote extends Struct.ComponentSchema {
  collectionName: 'components_shared_quotes'
  info: {
    displayName: 'Quote'
    icon: 'indent'
  }
  attributes: {
    author: Schema.Attribute.String
    blockId: Schema.Attribute.String
    body: Schema.Attribute.Text
    quote: Schema.Attribute.Text
    role: Schema.Attribute.String
    sourceUrl: Schema.Attribute.String
    title: Schema.Attribute.String
  }
}

export interface SharedReference extends Struct.ComponentSchema {
  collectionName: 'components_shared_references'
  info: {
    description: 'A bibliographic source, cited in the body as [@key]'
    displayName: 'Reference'
    icon: 'book'
  }
  attributes: {
    accessedAt: Schema.Attribute.Date
    authors: Schema.Attribute.Text & Schema.Attribute.Required
    container: Schema.Attribute.String
    doi: Schema.Attribute.String
    issue: Schema.Attribute.String &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 32
      }>
    key: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 64
      }>
    language: Schema.Attribute.String &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 35
      }>
    pages: Schema.Attribute.String &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 32
      }>
    title: Schema.Attribute.String & Schema.Attribute.Required
    type: Schema.Attribute.Enumeration<
      ['journal', 'conference', 'preprint', 'book', 'chapter', 'web', 'software', 'docs']
    > &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'journal'>
    url: Schema.Attribute.String
    venueLabel: Schema.Attribute.String &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 80
      }>
    volume: Schema.Attribute.String &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 32
      }>
    year: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 16
      }>
  }
}

export interface SharedRichText extends Struct.ComponentSchema {
  collectionName: 'components_shared_rich_texts'
  info: {
    description: ''
    displayName: 'Rich text'
    icon: 'align-justify'
  }
  attributes: {
    blockId: Schema.Attribute.String
    body: Schema.Attribute.RichText
  }
}

export interface SharedSeo extends Struct.ComponentSchema {
  collectionName: 'components_shared_seos'
  info: {
    description: ''
    displayName: 'seo'
    icon: 'search'
  }
  attributes: {
    canonicalURL: Schema.Attribute.String
    keywords: Schema.Attribute.Text
    metaDescription: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 50
      }>
    metaImage: Schema.Attribute.Media<'images' | 'files' | 'videos'> & Schema.Attribute.Required
    metaRobots: Schema.Attribute.String
    metaSocial: Schema.Attribute.Component<'shared.meta-social', true>
    metaTitle: Schema.Attribute.String & Schema.Attribute.Required
    metaViewport: Schema.Attribute.String
    structuredData: Schema.Attribute.JSON
  }
}

export interface SharedSlide extends Struct.ComponentSchema {
  collectionName: 'components_shared_slides'
  info: {
    description: 'One image of a gallery, with its own caption and credit'
    displayName: 'Slide'
    icon: 'picture'
  }
  attributes: {
    caption: Schema.Attribute.Text
    credit: Schema.Attribute.Component<'shared.image-credit', false>
    file: Schema.Attribute.Media<'images'> & Schema.Attribute.Required
    itemId: Schema.Attribute.String
  }
}

export interface SharedSlider extends Struct.ComponentSchema {
  collectionName: 'components_shared_sliders'
  info: {
    description: 'Retired: its content moved to Gallery, variant slider. A save that sends it is refused.'
    displayName: 'Slider (retired: use Gallery)'
    icon: 'address-book'
  }
  attributes: {
    blockId: Schema.Attribute.String
    files: Schema.Attribute.Media<'images', true>
    items: Schema.Attribute.Component<'shared.slide', true>
  }
}

export interface SharedStep extends Struct.ComponentSchema {
  collectionName: 'components_shared_step_items'
  info: {
    description: 'One step: its title and text, and an optional icon and date'
    displayName: 'Step'
    icon: 'check'
  }
  attributes: {
    date: Schema.Attribute.Date
    icon: Schema.Attribute.String & Schema.Attribute.CustomField<'plugin::micelio.icon'>
    itemId: Schema.Attribute.String
    text: Schema.Attribute.Text & Schema.Attribute.Required
    title: Schema.Attribute.String & Schema.Attribute.Required
  }
}

export interface SharedSteps extends Struct.ComponentSchema {
  collectionName: 'components_shared_steps'
  info: {
    description: 'An ordered list of steps, sometimes dated: a procedure or the history of a project'
    displayName: 'Steps'
    icon: 'bulletList'
  }
  attributes: {
    blockId: Schema.Attribute.String
    iconStyle: Schema.Attribute.Enumeration<['outline', 'filled']> &
      Schema.Attribute.DefaultTo<'outline'>
    items: Schema.Attribute.Component<'shared.step', true> &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMax<
        {
          min: 1
        },
        number
      >
    variant: Schema.Attribute.Enumeration<['numbered', 'timeline']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'numbered'>
  }
}

export interface SharedTab extends Struct.ComponentSchema {
  collectionName: 'components_shared_tab_items'
  info: {
    description: 'One tab: its label, the text of its panel in Markdown without headings, and an optional icon'
    displayName: 'Tab'
    icon: 'file'
  }
  attributes: {
    body: Schema.Attribute.RichText & Schema.Attribute.Required
    icon: Schema.Attribute.String & Schema.Attribute.CustomField<'plugin::micelio.icon'>
    itemId: Schema.Attribute.String
    label: Schema.Attribute.String & Schema.Attribute.Required
  }
}

export interface SharedTable extends Struct.ComponentSchema {
  collectionName: 'components_shared_tables'
  info: {
    description: 'A table of data with a caption, header cells and a header column'
    displayName: 'Table'
    icon: 'grid'
  }
  attributes: {
    blockId: Schema.Attribute.String
    caption: Schema.Attribute.Text
    columns: Schema.Attribute.Component<'shared.table-column', true>
    headerColumn: Schema.Attribute.Boolean
    rows: Schema.Attribute.Component<'shared.table-row', true>
  }
}

export interface SharedTableColumn extends Struct.ComponentSchema {
  collectionName: 'components_shared_table_columns'
  info: {
    description: 'A column of a table: its header label and how its cells align'
    displayName: 'Table column'
    icon: 'grid'
  }
  attributes: {
    align: Schema.Attribute.Enumeration<['start', 'center']>
    itemId: Schema.Attribute.String
    label: Schema.Attribute.String
  }
}

export interface SharedTableRow extends Struct.ComponentSchema {
  collectionName: 'components_shared_table_rows'
  info: {
    description: 'A row of a table: one string per column, in the order of the columns'
    displayName: 'Table row'
    icon: 'grid'
  }
  attributes: {
    cells: Schema.Attribute.JSON
    itemId: Schema.Attribute.String
  }
}

export interface SharedTabs extends Struct.ComponentSchema {
  collectionName: 'components_shared_tabs'
  info: {
    description: 'Panels of text behind a row of labels: the same procedure per platform, or the same code per language'
    displayName: 'Tabs'
    icon: 'apps'
  }
  attributes: {
    blockId: Schema.Attribute.String
    iconStyle: Schema.Attribute.Enumeration<['outline', 'filled']> &
      Schema.Attribute.DefaultTo<'outline'>
    items: Schema.Attribute.Component<'shared.tab', true> &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMax<
        {
          min: 1
        },
        number
      >
    variant: Schema.Attribute.Enumeration<['tabs', 'pills']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'tabs'>
  }
}

export interface SharedTechItem extends Struct.ComponentSchema {
  collectionName: 'components_shared_tech_items'
  info: {
    description: 'A single technology name'
    displayName: 'Tech Item'
    icon: 'tag'
  }
  attributes: {
    name: Schema.Attribute.String & Schema.Attribute.Required
  }
}

export interface SharedToc extends Struct.ComponentSchema {
  collectionName: 'components_shared_tocs'
  info: {
    description: 'Links to the headings of the page, down to a depth. The list is built when the page renders, never stored'
    displayName: 'Table of contents'
    icon: 'bulletList'
  }
  attributes: {
    blockId: Schema.Attribute.String
    depth: Schema.Attribute.Integer &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMax<
        {
          max: 3
          min: 2
        },
        number
      > &
      Schema.Attribute.DefaultTo<3>
    title: Schema.Attribute.String
  }
}

export interface SharedTranslationCredit extends Struct.ComponentSchema {
  collectionName: 'components_shared_translation_credits'
  info: {
    description: 'The fediverse actor of whoever translated a locale of an article'
    displayName: 'Translation credit'
    icon: 'globe'
  }
  attributes: {
    actorUrl: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 255
      }>
  }
}

export interface SiteAccentOverride extends Struct.ComponentSchema {
  collectionName: 'components_site_accent_overrides'
  info: {
    description: "Accent color for one of the theme's modes. The frontend adjusts it if it fails contrast"
    displayName: 'Accent override'
    icon: 'paint'
  }
  attributes: {
    color: Schema.Attribute.String & Schema.Attribute.Required
    mode: Schema.Attribute.String & Schema.Attribute.Required
  }
}

export interface SiteAuthor extends Struct.ComponentSchema {
  collectionName: 'components_site_authors'
  info: {
    description: 'Who writes the site'
    displayName: 'Author'
    icon: 'user'
  }
  attributes: {
    name: Schema.Attribute.String & Schema.Attribute.Required
    url: Schema.Attribute.String
  }
}

export interface SiteFediverse extends Struct.ComponentSchema {
  collectionName: 'components_site_fediverses'
  info: {
    description: "How the blog's fediverse account looks (name, bio, header). Empty fields use the site identity"
    displayName: 'Fediverse profile'
    icon: 'globe'
  }
  attributes: {
    discoverable: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>
    displayName: Schema.Attribute.String &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 100
      }>
    header: Schema.Attribute.Media<'images'>
    objectType: Schema.Attribute.Enumeration<['article', 'note']> &
      Schema.Attribute.DefaultTo<'note'>
    sourceUrl: Schema.Attribute.String
    summary: Schema.Attribute.Text &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 500
      }>
    username: Schema.Attribute.String &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 30
      }>
  }
}

export interface SiteModules extends Struct.ComponentSchema {
  collectionName: 'components_site_modules'
  info: {
    description: 'Features the frontend turns on. All of them are on unless turned off here'
    displayName: 'Modules'
    icon: 'puzzle'
  }
  attributes: {
    accounts: Schema.Attribute.Boolean &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<true>
    comments: Schema.Attribute.Boolean &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<true>
    drafts: Schema.Attribute.Boolean & Schema.Attribute.Required & Schema.Attribute.DefaultTo<true>
    fediverse: Schema.Attribute.Boolean &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<true>
    newsletter: Schema.Attribute.Boolean &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<true>
    search: Schema.Attribute.Boolean & Schema.Attribute.Required & Schema.Attribute.DefaultTo<true>
    support: Schema.Attribute.Boolean & Schema.Attribute.Required & Schema.Attribute.DefaultTo<true>
  }
}

export interface SiteSocialLink extends Struct.ComponentSchema {
  collectionName: 'components_site_social_links'
  info: {
    description: 'A profile of the site on another network'
    displayName: 'Social link'
    icon: 'link'
  }
  attributes: {
    network: Schema.Attribute.Enumeration<
      ['github', 'gitlab', 'codeberg', 'linkedin', 'mastodon', 'bluesky', 'x', 'website']
    > &
      Schema.Attribute.Required
    url: Schema.Attribute.String & Schema.Attribute.Required
  }
}

export interface SiteTheme extends Struct.ComponentSchema {
  collectionName: 'components_site_themes'
  info: {
    description: 'Installed theme, pinned to an exact version and digest from the registry (micelio ADR 0008 and 0009), and its bounded overrides (ADR 0005). Empty fields use the theme as it is'
    displayName: 'Theme'
    icon: 'brush'
  }
  attributes: {
    accentOverrides: Schema.Attribute.Component<'site.accent-override', true>
    defaultMode: Schema.Attribute.String
    displayFont: Schema.Attribute.Enumeration<
      ['archivo', 'fraunces', 'bricolage-grotesque', 'newsreader', 'space-grotesk']
    >
    themeDigest: Schema.Attribute.String
    themeId: Schema.Attribute.String & Schema.Attribute.CustomField<'global::theme-picker'>
    themeVersion: Schema.Attribute.String &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 128
      }>
  }
}

declare module '@strapi/strapi' {
  export namespace Public {
    export interface ComponentSchemas {
      'about.contact': AboutContact
      'about.contact-link': AboutContactLink
      'about.fact': AboutFact
      'about.item': AboutItem
      'about.link': AboutLink
      'about.open-source': AboutOpenSource
      'about.principles': AboutPrinciples
      'about.profile': AboutProfile
      'about.project': AboutProject
      'about.projects': AboutProjects
      'about.statement': AboutStatement
      'about.topic': AboutTopic
      'about.topics': AboutTopics
      'micelio-editorial.editorial': MicelioEditorialEditorial
      'micelio-page.visibility': MicelioPageVisibility
      'micelio-site.accent-override': MicelioSiteAccentOverride
      'micelio-site.author': MicelioSiteAuthor
      'micelio-site.fediverse': MicelioSiteFediverse
      'micelio-site.installed-theme': MicelioSiteInstalledTheme
      'micelio-site.modules': MicelioSiteModules
      'micelio-site.social-link': MicelioSiteSocialLink
      'micelio-site.theme': MicelioSiteTheme
      'section.cta': SectionCta
      'section.faq': SectionFaq
      'section.faq-item': SectionFaqItem
      'section.feature-grid': SectionFeatureGrid
      'section.feature-item': SectionFeatureItem
      'section.gallery': SectionGallery
      'section.group': SectionGroup
      'section.hero': SectionHero
      'section.hero-badge': SectionHeroBadge
      'section.link': SectionLink
      'section.logo': SectionLogo
      'section.logo-cloud': SectionLogoCloud
      'section.media-bullet': SectionMediaBullet
      'section.media-showcase': SectionMediaShowcase
      'section.newsletter': SectionNewsletter
      'section.plan': SectionPlan
      'section.plan-feature': SectionPlanFeature
      'section.plan-price': SectionPlanPrice
      'section.post-list': SectionPostList
      'section.pricing': SectionPricing
      'section.reusable': SectionReusable
      'section.rich-text': SectionRichText
      'section.scene': SectionScene
      'section.stat': SectionStat
      'section.stats': SectionStats
      'section.testimonial': SectionTestimonial
      'section.testimonials': SectionTestimonials
      'shared.badge': SharedBadge
      'shared.callout': SharedCallout
      'shared.changelog': SharedChangelog
      'shared.changelog-entry': SharedChangelogEntry
      'shared.changelog-tag': SharedChangelogTag
      'shared.code': SharedCode
      'shared.comparison': SharedComparison
      'shared.comparison-cell': SharedComparisonCell
      'shared.comparison-column': SharedComparisonColumn
      'shared.comparison-row': SharedComparisonRow
      'shared.image-credit': SharedImageCredit
      'shared.media': SharedMedia
      'shared.meta-social': SharedMetaSocial
      'shared.playground': SharedPlayground
      'shared.quote': SharedQuote
      'shared.reference': SharedReference
      'shared.rich-text': SharedRichText
      'shared.seo': SharedSeo
      'shared.slide': SharedSlide
      'shared.slider': SharedSlider
      'shared.step': SharedStep
      'shared.steps': SharedSteps
      'shared.tab': SharedTab
      'shared.table': SharedTable
      'shared.table-column': SharedTableColumn
      'shared.table-row': SharedTableRow
      'shared.tabs': SharedTabs
      'shared.tech-item': SharedTechItem
      'shared.toc': SharedToc
      'shared.translation-credit': SharedTranslationCredit
      'site.accent-override': SiteAccentOverride
      'site.author': SiteAuthor
      'site.fediverse': SiteFediverse
      'site.modules': SiteModules
      'site.social-link': SiteSocialLink
      'site.theme': SiteTheme
    }
  }
}
