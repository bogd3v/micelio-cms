import { describe, it, expect, afterEach } from '@jest/globals'
import { env } from '@strapi/utils'
import config from '../config/database'

// The database client comes from the environment as a plain string: the two the
// distribution ships a driver for keep their settings, any other stops the boot.

describe('database configuration', () => {
  const saved = { ...process.env }

  afterEach(() => {
    process.env = { ...saved }
  })

  it('keeps the settings of sqlite, the default client', () => {
    delete process.env.DATABASE_CLIENT

    const { connection } = config({ env })

    expect(connection.client).toBe('sqlite')
    expect(connection).toHaveProperty('useNullAsDefault', true)
  })

  it('keeps the settings of postgres', () => {
    process.env.DATABASE_CLIENT = 'postgres'
    process.env.DATABASE_HOST = 'db'

    const { connection } = config({ env })

    expect(connection.client).toBe('postgres')
    expect(connection).toHaveProperty('connection.host', 'db')
  })

  it('refuses a client the distribution has no driver for', () => {
    process.env.DATABASE_CLIENT = 'mysql'

    expect(() => config({ env })).toThrow('DATABASE_CLIENT must be postgres or sqlite, not mysql')
  })
})
