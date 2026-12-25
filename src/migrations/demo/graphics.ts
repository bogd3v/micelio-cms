/**
 * The files the demo seed uploads, drawn in code: the logo, the covers, the icons
 * and the 3D model. None is a third party's, so none carries a license.
 */

/** The demo's mark, used as logo and favicon: a sprout in a circle. */
export const DEMO_LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
  <circle cx="32" cy="32" r="30" fill="#4f7942"/>
  <path d="M32 50 V30" stroke="#ffffff" stroke-width="4" stroke-linecap="round"/>
  <path d="M32 32 C 22 32, 17 25, 18 17 C 27 17, 32 23, 32 32 Z" fill="#ffffff"/>
  <path d="M32 36 C 41 36, 47 30, 46 22 C 37 22, 32 28, 32 36 Z" fill="#e8f0e3"/>
</svg>
`

/** A simple, deterministic cover for an article: a sky, a hill and a sun. */
export function coverSvg([background, hill, sun]: [string, string, string]): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="${background}"/>
  <circle cx="900" cy="190" r="90" fill="${sun}"/>
  <path d="M0 470 C 250 330, 520 360, 760 440 S 1080 520, 1200 430 L 1200 630 L 0 630 Z" fill="${hill}"/>
  <path d="M0 540 C 300 470, 640 500, 1200 520 L 1200 630 L 0 630 Z" fill="${hill}" opacity="0.6"/>
</svg>
`
}

/** A small square icon for the feature grid and the logo cloud. */
export function iconSvg(color: string, shape: 'circle' | 'square' | 'triangle'): string {
  const mark = {
    circle: `<circle cx="32" cy="32" r="18" fill="${color}"/>`,
    square: `<rect x="15" y="15" width="34" height="34" rx="6" fill="${color}"/>`,
    triangle: `<path d="M32 12 L54 50 H10 Z" fill="${color}"/>`,
  }[shape]
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">${mark}</svg>\n`
}

/**
 * The smallest useful glTF for the `scene` section: one triangle, its buffer
 * embedded as a data URI, so the demo needs no binary file.
 */
export function triangleGltf(): string {
  const positions = Buffer.from(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]).buffer)
  return JSON.stringify({
    asset: { version: '2.0', generator: 'micelio-cms demo seed' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    buffers: [
      {
        byteLength: positions.length,
        uri: `data:application/octet-stream;base64,${positions.toString('base64')}`,
      },
    ],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: positions.length, target: 34962 }],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: 3,
        type: 'VEC3',
        min: [0, 0, 0],
        max: [1, 1, 0],
      },
    ],
  })
}
