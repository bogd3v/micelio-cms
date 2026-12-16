import { describe, expect, it } from '@jest/globals'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// The dynamic demo gives its frontend a theme store (#582): a volume the server installs registry
// themes into, owned by the frontend's user before the frontend starts.

const compose = readFileSync(join(__dirname, '..', 'compose.demo.yml'), 'utf8')

/** The lines under `header` at `indent` spaces, up to the next line indented no deeper, without comments. */
function block(text: string, header: string, indent: number): string {
  const lines = text.split('\n').filter((line) => !/^\s*#/.test(line))
  const start = lines.indexOf(`${' '.repeat(indent)}${header}`)
  if (start < 0) return ''
  const rest = lines.slice(start + 1)
  const end = rest.findIndex(
    (line) => line.trim() !== '' && !line.startsWith(' '.repeat(indent + 1))
  )
  return rest.slice(0, end < 0 ? rest.length : end).join('\n')
}

const service = (name: string): string => block(block(compose, 'services:', 0), `${name}:`, 2)

/** The items of the list under `key` of a service (`volumes:`, `entrypoint:`). */
function items(text: string, header: string): string[] {
  return [...block(text, header, 4).matchAll(/^ {6}- (.+)$/gm)].map((match) => match[1] ?? '')
}

describe('compose.demo.yml and the theme store', () => {
  it('gives the frontend a theme store on a volume of its own', () => {
    const frontend = service('frontend')
    expect(block(frontend, 'environment:', 4)).toMatch(/^ {6}MICELIO_THEME_STORE: \/themes$/m)
    expect(items(frontend, 'volumes:')).toContain('demo-themes:/themes')
    expect(block(compose, 'volumes:', 0)).toMatch(/^ {2}demo-themes:$/m)
    for (const name of ['init', 'db', 'cms']) expect(service(name)).not.toContain('demo-themes')
  })

  it("gives the volume to the frontend's user before the frontend starts, and mounts no secret there", () => {
    const store = service('theme-store')
    expect(block(store, 'extends:', 4)).toMatch(/^ {6}service: init$/m)
    expect(items(store, 'entrypoint:')).toEqual([
      'node',
      '-e',
      "require('fs').chownSync('/themes', 65532, 65532)",
    ])
    // `!override`: without it the mounts of `init`, demo-secrets among them, would be merged in.
    expect(items(store, 'volumes: !override')).toEqual(['demo-themes:/themes'])
    expect(store).not.toContain('demo-secrets')
    expect(store).not.toMatch(/^ {4}image:/m)
    expect(block(block(service('frontend'), 'depends_on:', 4), 'theme-store:', 6)).toMatch(
      /^ {8}condition: service_completed_successfully$/m
    )
  })
})
