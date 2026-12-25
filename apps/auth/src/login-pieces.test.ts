import { describe, expect, test } from 'bun:test'
import { randomBytes } from 'node:crypto'
import { checkNothing, checkPassword, hashPassword, passwordProblem } from './passwords'
import { decrypt, encrypt, hashToken, newToken, sameText } from './secrets'
import { base32, hotp, otpauthUri, stepAt, verifyTotp } from './totp'

describe('TOTP (RFC 6238 / 4226)', () => {
  const rfcSecret = Buffer.from('12345678901234567890')

  test('the RFC 4226 HOTP values', () => {
    const expected = ['755224', '287082', '359152', '969429', '338314', '254676', '287922', '162583', '399871', '520489']
    expect(expected.map((_, counter) => hotp(rfcSecret, counter))).toEqual(expected)
  })

  test('the RFC 6238 SHA-1 values (last 6 digits)', () => {
    for (const [seconds, code] of [
      [59, '287082'],
      [1111111109, '081804'],
      [1111111111, '050471'],
      [1234567890, '005924'],
      [2000000000, '279037'],
    ] as const)
      expect(hotp(rfcSecret, stepAt(seconds * 1000))).toBe(code)
  })

  test('good now and either side, never twice, never older', () => {
    const now = 1_800_000_000_000
    const step = stepAt(now)
    expect(verifyTotp(rfcSecret, hotp(rfcSecret, step), { now })).toBe(step)
    expect(verifyTotp(rfcSecret, hotp(rfcSecret, step - 1), { now })).toBe(step - 1)
    expect(verifyTotp(rfcSecret, hotp(rfcSecret, step + 1), { now })).toBe(step + 1)
    expect(verifyTotp(rfcSecret, hotp(rfcSecret, step - 2), { now })).toBeNull()
    expect(verifyTotp(rfcSecret, hotp(rfcSecret, step), { now, lastStep: step })).toBeNull()
    expect(verifyTotp(rfcSecret, hotp(rfcSecret, step - 1), { now, lastStep: step })).toBeNull()
    expect(verifyTotp(rfcSecret, `${hotp(rfcSecret, step).slice(0, 3)} ${hotp(rfcSecret, step).slice(3)}`, { now })).toBe(step)
    for (const bad of ['', '12345', '1234567', 'abcdef']) expect(verifyTotp(rfcSecret, bad, { now })).toBeNull()
  })

  test('base32 and the app’s URI', () => {
    expect(base32(Buffer.from('foobar'))).toBe('MZXW6YTBOI')
    const uri = otpauthUri({ secret: rfcSecret, account: 'admin' })
    expect(uri).toStartWith('otpauth://totp/Social%20APIs:admin?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ')
    expect(uri).toContain('period=30')
  })
})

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

describe('passwords', () => {
  test('long enough, not common, not the username, no rules about symbols', () => {
    expect(passwordProblem('corto123', 'ana')).toBe('too_short')
    expect(passwordProblem('a'.repeat(257), 'ana')).toBe('too_long')
    expect(passwordProblem('qwertyuiop123', 'ana')).toBe('too_common')
    expect(passwordProblem('QWERTYUIOP123', 'ana')).toBe('too_common')
    expect(passwordProblem('aaaaaaaaaaaaaa', 'ana')).toBe('too_common')
    expect(passwordProblem('ababababababab', 'ana')).toBe('too_common')
    expect(passwordProblem('soy-maria-garcia-2026', 'maria-garcia')).toBe('like_username')
    expect(passwordProblem('caballo bateria grapa correcta', 'ana')).toBeNull()
    expect(passwordProblem('ñandú en la montaña', 'ana')).toBeNull()
  })

  test('Argon2id, checked; a missing user takes the same work', async () => {
    const hash = await hashPassword('caballo bateria grapa correcta')
    expect(hash).toStartWith('$argon2id$')
    expect(await checkPassword('caballo bateria grapa correcta', hash)).toBe(true)
    expect(await checkPassword('caballo bateria grapa correctA', hash)).toBe(false)
    expect(await checkNothing('anything')).toBe(false)
  })
})
