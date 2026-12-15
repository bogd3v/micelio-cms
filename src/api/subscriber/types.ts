import type { LOOKUP_FIELDS } from './constants'

/** An attribute `findOneBy` can match on. */
export type LookupField = (typeof LOOKUP_FIELDS)[number]
