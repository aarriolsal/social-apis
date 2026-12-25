import { describe, expect, test } from 'bun:test'
import { randomBytes } from 'node:crypto'
import { decrypt, encrypt, hashToken, newToken, sameText } from '../src/secrets'

describe('secrets', () => {
  const key = randomBytes(32)

  test('encrypted for one user only, and any change is noticed', () => {
    const sealed = encrypt(key, Buffer.from('totp secret'), 'user-1')
    expect(decrypt(key, sealed, 'user-1').toString()).toBe('totp secret')
    expect(() => decrypt(key, sealed, 'user-2')).toThrow()
    expect(() => decrypt(randomBytes(32), sealed, 'user-1')).toThrow()
    const raw = Buffer.from(sealed, 'base64')
    raw[raw.length - 1] ^= 1
    expect(() => decrypt(key, raw.toString('base64'), 'user-1')).toThrow()
    expect(encrypt(key, Buffer.from('x'), 'u')).not.toBe(encrypt(key, Buffer.from('x'), 'u'))
  })

  test('tokens are long, random and stored only as a hash', () => {
    const token = newToken()
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(newToken()).not.toBe(token)
    expect(hashToken(token)).toMatch(/^[0-9a-f]{64}$/)
    expect(sameText('abc', 'abc')).toBe(true)
    expect(sameText('abc', 'abd')).toBe(false)
    expect(sameText('abc', 'abcd')).toBe(false)
  })
})
