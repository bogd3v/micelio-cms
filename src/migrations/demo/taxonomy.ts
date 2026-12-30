import type { Localized } from './content'

/** A demo category, identified by `slug`, with its localized text. */
export interface DemoCategory {
  slug: string
  /** Position in the category lists and, without `color`, the rank that picks the color. */
  order: number
  /** Shown in the places the theme reserves for the main categories. */
  featured: boolean
  /** Pins the color role (1 to 5) instead of following `order`. */
  color?: number
  text: Localized<{ name: string; description: string }>
}

/** Categories of the demo site. */
export const DEMO_CATEGORIES: DemoCategory[] = [
  {
    slug: 'garden',
    order: 1,
    featured: true,
    color: 2,
    text: {
      en: { name: 'Garden', description: 'Growing food on balconies, roofs and window sills.' },
      es: { name: 'Huerta', description: 'Cultivar comida en balcones, terrazas y ventanas.' },
    },
  },
  {
    slug: 'kitchen',
    order: 2,
    featured: false,
    text: {
      en: { name: 'Kitchen', description: 'What to cook with what the garden gives.' },
      es: { name: 'Cocina', description: 'Qué cocinar con lo que da la huerta.' },
    },
  },
]

/** A demo tag, identified by `slug`, with its localized name. */
export interface DemoTag {
  slug: string
  name: Localized<string>
}

/** Tags of the demo site. */
export const DEMO_TAGS: DemoTag[] = [
  { slug: 'beginners', name: { en: 'Beginners', es: 'Principiantes' } },
  { slug: 'compost', name: { en: 'Compost', es: 'Compost' } },
  { slug: 'seasonal', name: { en: 'Seasonal', es: 'De temporada' } },
]
