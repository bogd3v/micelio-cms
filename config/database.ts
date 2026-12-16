import path from 'path'
import type { Core } from '@strapi/strapi'

const config = ({ env }: Core.Config.Shared.ConfigParams): Core.Config.Database => {
  // sqlite locally, in tests and on staging; postgres in production.
  const client = env('DATABASE_CLIENT', 'sqlite')

  const connections = {
    postgres: {
      connection: {
        connectionString: env('DATABASE_URL'),
        host: env('DATABASE_HOST', 'localhost'),
        port: env.int('DATABASE_PORT', 5432),
        database: env('DATABASE_NAME', 'strapi'),
        user: env('DATABASE_USERNAME', 'strapi'),
        password: env('DATABASE_PASSWORD'),
        ssl: env.bool('DATABASE_SSL', false) && {
          key: env('DATABASE_SSL_KEY', undefined),
          cert: env('DATABASE_SSL_CERT', undefined),
          ca: env('DATABASE_SSL_CA', undefined),
          capath: env('DATABASE_SSL_CAPATH', undefined),
          cipher: env('DATABASE_SSL_CIPHER', undefined),
          rejectUnauthorized: env.bool('DATABASE_SSL_REJECT_UNAUTHORIZED', true),
        },
        schema: env('DATABASE_SCHEMA', 'public'),
      },
      pool: { min: env.int('DATABASE_POOL_MIN', 2), max: env.int('DATABASE_POOL_MAX', 10) },
    },
    sqlite: {
      connection: {
        filename: path.join(__dirname, '..', '..', env('DATABASE_FILENAME', '.tmp/data.db')),
      },
      useNullAsDefault: true,
    },
  }

  const settings: Record<string, object> = connections
  const connection = {
    client,
    ...settings[client],
    acquireConnectionTimeout: env.int('DATABASE_CONNECTION_TIMEOUT', 60000),
  }
  if (!isDatabaseConnection(connection)) {
    throw new Error(`DATABASE_CLIENT must be postgres or sqlite, not ${client}`)
  }
  return { connection }
}

export default config

type DatabaseConnection = Core.Config.Database['connection']

/**
 * Whether `connection` names a client this distribution ships a driver for. The rest of the
 * settings are Strapi's to validate when it connects.
 */
function isDatabaseConnection(connection: { client: string }): connection is DatabaseConnection {
  return connection.client === 'postgres' || connection.client === 'sqlite'
}
