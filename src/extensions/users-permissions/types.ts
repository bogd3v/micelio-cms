/** A service of the users-permissions plugin, whose methods the extension wraps by name. */
export type Service = Record<string, unknown>

/** How the plugin exports a service: a factory that Strapi calls with its own instance. */
export type ServiceFactory = (args: { strapi: unknown }) => Service

/** A method of a service, called with whatever the caller of the plugin passes. */
export type Method = (...args: unknown[]) => unknown
