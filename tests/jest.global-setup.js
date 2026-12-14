const { compile } = require('@strapi/typescript-utils')

/**
 * Compiles the TypeScript sources into `dist/` once per Jest run. Suites then
 * boot Strapi from that output (`tests/strapi.ts`); compiling in every suite
 * made parallel workers overwrite each other's files and fail on half-written
 * JSON. The compile is the one of `compileStrapi()` plus an inline source map,
 * for the tests only, so the coverage of `dist/` is counted on `src/` and
 * `config/`.
 */
module.exports = async function globalSetup() {
  await compile(process.cwd(), { configOptions: { options: { inlineSourceMap: true } } })
}
