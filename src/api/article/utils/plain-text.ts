/**
 * Plain text of an article body, for searching its content. It keeps the
 * words a reader sees (including code) and drops Markdown and HTML syntax.
 */

import { isRecord, stringOf } from '../../../utils/shape'
import { CITATION_PATTERN } from './citations'

/** Hard cap so a huge article can't bloat every row it is copied into. */
const MAX_PLAIN_TEXT_LENGTH = 100_000

/** An HTML comment. */
const HTML_COMMENT = /<!--[\s\S]*?-->/g

/**
 * Something that reads as an HTML tag: a name followed by whitespace, `/` or
 * `>`, or a `<!` declaration. A `<` followed by anything else (`1 < 2`,
 * `Map<K, V>`) is text.
 */
const HTML_TAG = /<\/?[A-Za-z][A-Za-z0-9-]*(?:[\s/][^>]*)?>|<![^>]*>/g

/** A tag start with no `>` left to close it, removed when stripping keeps rebuilding tags. */
const TAG_START = /<(?=[A-Za-z/!])/g

/** A comment opener with no `-->` after it, which no other pattern removes. */
const COMMENT_OPEN = /<!--/g

/** Passes of tag stripping before the tag starts that remain are dropped. */
const MAX_STRIP_PASSES = 4

/** A fenced code block (to the end of the text when it is not closed) or an inline code span. */
const CODE =
  /^[ \t]*(?:```|~~~)[^\n]*\n[\s\S]*?(?:^[ \t]*(?:```|~~~)[^\n]*$|(?![\s\S]))|`+[^`\n]+`+/gm

/** One pass: complete comments, tags, then a comment opener that was never closed. */
function removeMarkup(text: string): string {
  return text.replace(HTML_COMMENT, '').replace(HTML_TAG, '').replace(COMMENT_OPEN, '')
}

/**
 * Removes the HTML tags and comments of a text and keeps every other `<`.
 * Stripping can bring the pieces of a tag together (`<scr<b>ipt>`), so it
 * repeats until nothing is left to strip. A few passes bound the work on
 * hostile nesting; what then remains of a tag start is dropped.
 */
function stripHtml(text: string): string {
  let current = text
  for (let pass = 0; pass < MAX_STRIP_PASSES; pass++) {
    const next = removeMarkup(current)
    if (next === current) return next
    current = next
  }
  return removeMarkup(current.replace(TAG_START, ''))
}

/** Strips the HTML of a Markdown text but leaves code, where `<` is what the author wrote. */
function stripHtmlOutsideCode(markdown: string): string {
  let result = ''
  let last = 0
  for (const match of markdown.matchAll(CODE)) {
    result += stripHtml(markdown.slice(last, match.index)) + match[0]
    last = match.index + match[0].length
  }
  return result + stripHtml(markdown.slice(last))
}

/**
 * Strips Markdown and HTML syntax from an article body, keeping the text a
 * reader sees: code as written, and a `<` that does not start a tag.
 */
export function markdownToPlainText(markdown: string): string {
  return (
    stripHtmlOutsideCode(markdown.replace(/\r\n?/g, '\n'))
      // Code fences: keep the code, drop the fences and their language tag.
      .replace(/^[ \t]*(```|~~~)[^\n]*$/gm, '')
      // Citation markers (`[@key]`), with the space before them.
      .replace(new RegExp(`[ \\t]*${CITATION_PATTERN.source}`, 'g'), '')
      // Images and links keep their visible text.
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/^[ \t]*\[[^\]]+\]:\s*\S+.*$/gm, '')
      // Block markers: headings, quotes, list bullets and numbers, rules, tables.
      .replace(/^[ \t]{0,3}#{1,6}\s+/gm, '')
      .replace(/^[ \t]*>+\s?/gm, '')
      .replace(/^[ \t]*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/gm, '')
      .replace(/^[ \t]*(?:[-*_][ \t]*){3,}$/gm, '')
      .replace(/^[ \t]*\|?(?:[ \t]*:?-+:?[ \t]*\|)+[ \t]*:?-*:?[ \t]*(?:\n|$)/gm, '')
      .replace(/^[ \t]*\|(.*)\|[ \t]*$/gm, (_row, cells: string) =>
        cells
          .split('|')
          .map((cell) => cell.trim())
          .join(' ')
      )
      // Inline emphasis (underscores only at word edges, so snake_case survives),
      // strike-through and code.
      .replace(/\*\*(.+?)\*\*/g, '$1')
      .replace(/(^|\W)__(.+?)__(?=\W|$)/g, '$1$2')
      .replace(/\*(\S(?:.*?\S)?)\*/g, '$1')
      .replace(/(^|\W)_(\S(?:.*?\S)?)_(?=\W|$)/g, '$1$2')
      .replace(/~~(.+?)~~/g, '$1')
      .replace(/`+([^`]+)`+/g, '$1')
      // Whitespace.
      .replace(/[ \t]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  )
}

/**
 * Plain text of the `blocks` dynamic zone, in order: rich-text bodies, quotes
 * and playground captions. A playground's code stays out, so it does not
 * flood search results and their snippets.
 */
export function blocksToPlainText(blocks: unknown): string {
  if (!Array.isArray(blocks)) return ''

  const parts: string[] = []
  for (const block of blocks) {
    if (!isRecord(block)) continue
    if (block.__component === 'shared.rich-text' && block.body) {
      parts.push(markdownToPlainText(stringOf(block.body, 'a block body')))
    } else if (block.__component === 'shared.quote') {
      if (block.title) parts.push(stringOf(block.title, 'a block title').trim())
      if (block.body) parts.push(markdownToPlainText(stringOf(block.body, 'a block body')))
    } else if (block.__component === 'shared.playground' && block.caption) {
      parts.push(stringOf(block.caption, 'a block caption').trim())
    }
  }
  return parts
    .filter((part) => part.length > 0)
    .join('\n\n')
    .slice(0, MAX_PLAIN_TEXT_LENGTH)
}

/**
 * A window of `text` around the first case-insensitive match of `query`, cut
 * at word boundaries, with an ellipsis where it was cut. Returns null when
 * `query` does not appear. The result is plain text: callers must escape it
 * before wrapping the match in markup.
 */
export function snippetAround(text: string, query: string, radius = 80): string | null {
  const flat = text.replace(/\s+/g, ' ').trim()
  const index = flat.toLocaleLowerCase().indexOf(query.toLocaleLowerCase())
  if (index === -1) return null

  let start = Math.max(0, index - radius)
  let end = Math.min(flat.length, index + query.length + radius)
  if (start > 0) {
    const space = flat.indexOf(' ', start)
    if (space !== -1 && space < index) start = space + 1
  }
  if (end < flat.length) {
    const space = flat.lastIndexOf(' ', end)
    if (space > index + query.length) end = space
  }

  return `${start > 0 ? '…' : ''}${flat.slice(start, end)}${end < flat.length ? '…' : ''}`
}
