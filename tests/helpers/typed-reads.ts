/**
 * Types for what the suites read from Strapi and from responses, which Strapi and supertest give as
 * `any`. They name the fields a suite relies on and check none of them: a suite asserts the values.
 */
import type { Response } from 'supertest'

/**
 * A response whose JSON body the suite names, for the variable that receives a supertest request:
 * `const res: Answer<{ data: Row[] }> = await request(server).get(path)`.
 */
export interface Answer<Body> extends Pick<Response, 'status' | 'headers' | 'text'> {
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
}

/** The roles of the admin panel. */
export function adminRoles(): AdminRoles {
  return serviceOf<AdminRoles>('admin::role')
}
