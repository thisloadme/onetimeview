import { beforeAll, describe, expect, it } from 'vitest'
import { hashPassword, verifyPassword } from './password'

describe('account password hashing', () => {
  let encoded: string

  beforeAll(async () => {
    encoded = await hashPassword('correct horse battery staple')
  })

  it('stores a salted scrypt hash, not the submitted password', () => {
    expect(encoded).toMatch(/^scrypt\$32768\$8\$1\$[a-f\d]{32}\$[a-f\d]{128}$/i)
    expect(encoded).not.toContain('correct horse battery staple')
  })

  it('accepts the matching password and rejects a different password', async () => {
    await expect(
      verifyPassword('correct horse battery staple', encoded)
    ).resolves.toBe(true)
    await expect(verifyPassword('wrong password', encoded)).resolves.toBe(false)
  })

  it('rejects malformed or unsupported hash encodings', async () => {
    await expect(
      verifyPassword('password', 'plain-text-password')
    ).resolves.toBe(false)
    await expect(
      verifyPassword('password', encoded.replace('32768', '16384'))
    ).resolves.toBe(false)
  })
})
