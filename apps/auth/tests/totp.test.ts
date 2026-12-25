import { describe, expect, test } from 'bun:test'
import { base32, hotp, otpauthUri, stepAt, verifyTotp } from '../src/totp'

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
