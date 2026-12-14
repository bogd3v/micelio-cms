import { describe, it, expect, afterEach } from '@jest/globals'
import { env } from '@strapi/utils'
import config from '../config/admin'

// The optional secrets of the admin configuration: an unset variable leaves its
// key out instead of holding `undefined`.

describe('admin configuration', () => {
  const saved = { ...process.env }

  afterEach(() => {
    process.env = { ...saved }
  })

  it('leaves the optional secrets out when their variables are unset', () => {
    delete process.env.TRANSFER_TOKEN_SALT
    delete process.env.ENCRYPTION_KEY

    const admin = config({ env })

    expect(Object.keys(admin.transfer?.token ?? {})).toEqual([])
    expect(Object.keys(admin.secrets ?? {})).toEqual([])
  })

  it('holds the optional secrets when their variables are set', () => {
    process.env.TRANSFER_TOKEN_SALT = 'test-transfer-token-salt'
    process.env.ENCRYPTION_KEY = 'test-encryption-key'

    const admin = config({ env })

    expect(admin.transfer?.token).toStrictEqual({ salt: 'test-transfer-token-salt' })
    expect(admin.secrets).toStrictEqual({ encryptionKey: 'test-encryption-key' })
  })
})
