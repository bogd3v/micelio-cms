import { describe, it, expect } from '@jest/globals'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  BUILD_TOKEN_PERMISSIONS,
  FRONTEND_TOKEN_PERMISSIONS,
  PREVIEW_FRONTEND_TOKEN_PERMISSIONS,
} from '../src/migrations/api-tokens'

// `docs/api-tokens.json` is the actions of each API token, resolved (`READ_ACTIONS` of the core
// plugin included), for micelio to compare its `docs/security.md` against. After changing a list,
// regenerate it with `npm run docs:api-tokens`.

const FILE = path.join(process.cwd(), 'docs', 'api-tokens.json')
const COMMAND = 'npm run docs:api-tokens'

const lists = {
  frontend: [...FRONTEND_TOKEN_PERMISSIONS].sort(),
  frontendWithPreview: [...PREVIEW_FRONTEND_TOKEN_PERMISSIONS].sort(),
  build: [...BUILD_TOKEN_PERMISSIONS].sort(),
}

const render = (value: typeof lists): string => `${JSON.stringify(value, null, 2)}\n`

function assertUpToDate(file: string): void {
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== render(lists)) {
    throw new Error(
      `docs/api-tokens.json differs from src/migrations/api-tokens.ts. Regenerate it with ${COMMAND}`
    )
  }
}

describe('docs/api-tokens.json', () => {
  if (process.env.UPDATE_API_TOKENS_DOC) {
    it('is regenerated', () => {
      fs.writeFileSync(FILE, render(lists))
    })
  }

  it('docs/api-tokens.json lists, sorted, the actions of every token src/migrations/api-tokens.ts creates', () => {
    assertUpToDate(FILE)
  })

  it('fails on a file that lacks an action of a list, naming npm run docs:api-tokens', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'api-tokens-doc-'))
    const copy = path.join(dir, 'api-tokens.json')
    try {
      fs.writeFileSync(copy, render(lists))
      expect(() => assertUpToDate(copy)).not.toThrow()
      for (const token of ['frontend', 'frontendWithPreview', 'build'] as const) {
        fs.writeFileSync(copy, render({ ...lists, [token]: lists[token].slice(1) }))
        expect(() => assertUpToDate(copy)).toThrow(COMMAND)
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
