import type { UmamiConfig, WebsiteTotals } from '../../../types/article-stat'
import { isRefusedRedirect } from '../../../utils/refused-redirect'
import { memberOf } from '../../../utils/shape'

/** Umami's own default page size for metrics. */
const PAGE_SIZE = 500
const TIMEOUT_MS = 15_000

/** Visitors of one URL path, as Umami reports them. */
export interface PathVisitors {
  /** URL path without the query string. */
  path: string
  /** Distinct sessions that viewed the path in the range. */
  visitors: number
}

/** Whether the Umami URL, website id and API key are all set; narrows `config` when true. */
export function isUmamiConfigured(config: UmamiConfig | undefined): config is UmamiConfig {
  return Boolean(config?.url && config.websiteId && config.apiKey)
}

async function getJson(config: UmamiConfig, url: URL): Promise<unknown> {
  let response: Response
  try {
    response = await fetch(url, {
      headers: { Authorization: `Bearer ${config.apiKey}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'error',
    })
  } catch (error) {
    if (isRefusedRedirect(error)) {
      throw new Error(
        `Umami answered with a redirect for ${url.pathname}, which is refused; set UMAMI_URL to the final address`
      )
    }
    throw error
  }
  if (!response.ok) {
    throw new Error(`Umami answered ${response.status} for ${url.pathname}`)
  }
  return await response.json()
}

/**
 * A property of what Umami answered, read as JavaScript reads it: a value that is not an object is
 * not refused for it, and lacks the fields of an answer. `null` is refused.
 */
function answerOf(value: unknown, key: string): unknown {
  return memberOf(value === null ? value : Object(value), key, 'the Umami answer')
}

function isIterable(value: unknown): value is Iterable<unknown> {
  return value !== null && typeof Reflect.get(Object(value), Symbol.iterator) === 'function'
}

/** Umami 3 answers plain numbers; older versions wrapped them in `{ value }`. */
function numberOf(value: unknown): number {
  const raw = value && typeof value === 'object' ? (value as { value?: unknown }).value : value
  return Number(raw) || 0
}

/** Whole-site visitors and page views in [startAt, endAt] (ms), from `/api/websites/:id/stats`. */
export async function fetchWebsiteTotals(
  config: UmamiConfig,
  range: { startAt: number; endAt: number }
): Promise<WebsiteTotals> {
  const url = new URL(`/api/websites/${encodeURIComponent(config.websiteId)}/stats`, config.url)
  url.search = new URLSearchParams({
    startAt: String(range.startAt),
    endAt: String(range.endAt),
  }).toString()
  const stats = await getJson(config, url)
  return {
    visitors: numberOf(answerOf(stats, 'visitors')),
    pageviews: numberOf(answerOf(stats, 'pageviews')),
  }
}

/**
 * Visitors per path in [startAt, endAt] (ms), from Umami's
 * `/api/websites/:id/metrics?type=path`, following its pagination.
 * Throws on any non-2xx answer, so a failed sync never overwrites good counts.
 */
export async function fetchPathVisitors(
  config: UmamiConfig,
  range: { startAt: number; endAt: number }
): Promise<PathVisitors[]> {
  const result: PathVisitors[] = []
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const url = new URL(`/api/websites/${encodeURIComponent(config.websiteId)}/metrics`, config.url)
    url.search = new URLSearchParams({
      type: 'path',
      startAt: String(range.startAt),
      endAt: String(range.endAt),
      limit: String(PAGE_SIZE),
      offset: String(offset),
    }).toString()

    const page = await getJson(config, url)
    if (!isIterable(page)) throw new TypeError('unexpected shape of the Umami metrics')
    for (const row of page) {
      result.push({
        path: String(answerOf(row, 'x')),
        visitors: Number(answerOf(row, 'y')) || 0,
      })
    }
    if (Number(answerOf(page, 'length')) < PAGE_SIZE) return result
  }
}
