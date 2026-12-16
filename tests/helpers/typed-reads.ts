/**
 * Types for what the suites read from Strapi and from responses, which Strapi and supertest give as
 * `any`. They name the fields a suite relies on and check none of them: a suite asserts the values.
 */
import type { Response } from 'supertest'

/**
 * A response whose JSON body the suite names, for the variable that receives a supertest request:
 * `const res: Answer<{ data: Row[] }> = await request(server).get(path)`.
 */
export interface Answer<Body> extends Pick<Response, 'status' | 'headers' | 'text' | 'type'> {
  body: Body
}

/** The body of an error of the content API. */
export interface ErrorBody {
  error: { message: string }
}

/** The body of `POST /admin/login`. */
export interface AdminLogin {
  data: { token?: string; accessToken: string }
}

/** The queries of `strapi.db.query(uid)` the suites use, over rows the caller names. */
interface Rows<Row> {
  findOne(params: object): Promise<Row | null>
  findMany(params?: object): Promise<Row[]>
  create(params: object): Promise<Row>
  update(params: object): Promise<unknown>
  updateMany(params: object): Promise<unknown>
  delete(params: object): Promise<unknown>
  deleteMany(params: object): Promise<unknown>
  count(params?: object): Promise<number>
}

/** The database queries of `uid`, with its rows read as `Row`. */
export function rowsOf<Row = unknown>(uid: string): Rows<Row> {
  return strapi.db.query(uid)
}

/** The service `uid`, read as `Service`. */
export function serviceOf<Service>(uid: string): Service {
  return strapi.service(uid as Parameters<typeof strapi.service>[0]) as Service
}

/** The service `name` of the plugin `plugin`, read as `Service`. */
export function pluginService<Service>(plugin: string, name: string): Service {
  return strapi.plugin(plugin).service(name) as Service
}

interface Locale {
  id: number
}

interface Locales {
  findByCode(code: string): Promise<Locale | null>
  getDefaultLocale(): Promise<string>
  setDefaultLocale(locale: { code: string }): Promise<unknown>
  create(locale: { code: string; name: string }): Promise<unknown>
  delete(locale: { id: number }): Promise<unknown>
}

/** The locales of the i18n plugin. */
export function locales(): Locales {
  return pluginService<Locales>('i18n', 'locales')
}

interface Jwt {
  /** A string under the default `jwtManagement`, `legacy-support`; under `refresh`, a promise. */
  issue(payload: { id: string | number }, options?: { notBefore: number }): string
}

/** The JWTs of users-permissions. */
export function jwt(): Jwt {
  return pluginService<Jwt>('users-permissions', 'jwt')
}

interface Users {
  add(values: Record<string, unknown>): Promise<{ id: number }>
}

/** The users of users-permissions. */
export function users(): Users {
  return pluginService<Users>('users-permissions', 'user')
}

/** Reloads what users-permissions holds of the roles, so a new permission takes effect. */
export async function reloadPermissions(): Promise<void> {
  await serviceOf<{ initialize(): Promise<unknown> }>(
    'plugin::users-permissions.users-permissions'
  ).initialize()
}

interface AdminUsers {
  create(attributes: Record<string, unknown>): Promise<{ id: number }>
}

/** The users of the admin panel. */
export function adminUsers(): AdminUsers {
  return serviceOf<AdminUsers>('admin::user')
}

interface AdminRoles {
  getSuperAdmin(): Promise<{ id: number } | null>
  create(attributes: { name: string; description: string }): Promise<{ id: number }>
  addPermissions(roleId: number, permissions: object[]): Promise<unknown>
  assignPermissions(roleId: number, permissions: object[]): Promise<unknown>
}

/** The roles of the admin panel. */
export function adminRoles(): AdminRoles {
  return serviceOf<AdminRoles>('admin::role')
}

interface ApiTokens {
  create(token: {
    name: string
    type: 'full-access' | 'read-only' | 'custom'
    lifespan: number | null
    description?: string
    permissions?: string[]
  }): Promise<{ id: number; accessKey: string }>
}

/** The API tokens of the admin panel. */
export function apiTokens(): ApiTokens {
  return serviceOf<ApiTokens>('admin::api-token')
}

/**
 * A message passed to `strapi.log`, as text. Strapi types it as `string | object`; the suites log
 * strings, which stay as they are, and read them back to match them.
 */
export function logText(message: unknown): string {
  return typeof message === 'string' ? message : JSON.stringify(message)
}

interface Uploads {
  upload(params: {
    files: { filepath: string; originalFilename: string; mimetype: string; size: number }
    data: { fileInfo: { name: string } }
  }): Promise<{ id: number }[]>
  remove(file: unknown): Promise<unknown>
}

/** The upload service of the upload plugin. */
export function uploads(): Uploads {
  return pluginService<Uploads>('upload', 'upload')
}

/** What the admin shows of the fields `Field`: the description of each. */
interface Configuration<Field extends string> {
  metadatas: Record<Field, { edit: { description: string } }>
}

interface AdminContentTypes {
  findConfiguration<Field extends string>(contentType: {
    uid: string
  }): Promise<Configuration<Field>>
}

interface AdminComponents {
  findComponent(uid: string): { attributes: Record<string, unknown> }
  findConfiguration<Field extends string>(component: unknown): Promise<Configuration<Field>>
}

/** The Content Manager's service for content types, which reads what the admin shows of a field. */
export function adminContentTypes(): AdminContentTypes {
  return pluginService<AdminContentTypes>('content-manager', 'content-types')
}

/** The Content Manager's service for components. */
export function adminComponents(): AdminComponents {
  return pluginService<AdminComponents>('content-manager', 'components')
}
