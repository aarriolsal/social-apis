import { describe, expect, test } from 'bun:test'
import { isIssuedToken, parseAuthReply, parseKeySet, parseTokenRequest, subjects, tokenRequester, type PublicKey } from '../src'

const USER = '0b8e3a52-3f1e-4c55-9d43-8f8d5d1b2c3a'
const key: PublicKey = { kty: 'OKP', crv: 'Ed25519', x: 'A'.repeat(43), kid: 'k1', alg: 'EdDSA', use: 'sig' }

describe('token requests', () => {
  test('for a service, on behalf of a user or of nobody', () => {
    expect(parseTokenRequest({ v: 1, aud: 'x', sub: USER })).toEqual({ v: 1, aud: 'x', sub: USER })
    expect(parseTokenRequest({ v: 1, aud: 'tiktok', sub: null, extra: true })).toEqual({ v: 1, aud: 'tiktok', sub: null })
  })

  test('anything off is refused', () => {
    for (const value of [
      null,
      { v: 2, aud: 'x', sub: null },
      { v: 1, aud: 'x.y', sub: null },
      { v: 1, aud: '*', sub: null },
      { v: 1, aud: 'x', sub: 'admin' },
      { v: 1, aud: 'x' },
    ])
      expect(parseTokenRequest(value)).toBeNull()
  })

  test('the subject says who asks', () => {
    expect(subjects.authToken('gateway')).toBe('rpc.auth.token.gateway')
    expect(tokenRequester('rpc.auth.token.gateway')).toBe('gateway')
    expect(tokenRequester('rpc.auth.token.a.b')).toBeNull()
    expect(tokenRequester('rpc.auth.keys')).toBeNull()
    expect(() => subjects.authToken('*')).toThrow()
  })
})

describe('key sets', () => {
  test('public Ed25519 keys only', () => {
    expect(parseKeySet({ v: 1, keys: [key] })).toEqual({ v: 1, keys: [key] })
    expect(parseKeySet({ v: 1, keys: [] })).toEqual({ v: 1, keys: [] })
  })

  test('a private key is refused, not just dropped', () => {
    expect(parseKeySet({ v: 1, keys: [{ ...key, d: 'B'.repeat(43) }] })).toBeNull()
  })

  test('another kind of key or a malformed one is refused', () => {
    for (const bad of [
      { ...key, kty: 'RSA' },
      { ...key, crv: 'X25519' },
      { ...key, alg: 'none' },
      { ...key, x: 'short' },
      { ...key, x: '+'.repeat(43) },
      { ...key, kid: '' },
      { ...key, use: 'enc' },
    ])
      expect(parseKeySet({ v: 1, keys: [bad] })).toBeNull()
    expect(parseKeySet({ v: 1, keys: Array.from({ length: 11 }, () => key) })).toBeNull()
  })
})

describe('replies', () => {
  test('a token, or why not', () => {
    const issued = { token: 'aaa.bbb.ccc', expires_at: 1767000000 }
    expect(parseAuthReply({ ok: true, result: issued }, isIssuedToken)).toEqual({ ok: true, result: issued })
    expect(parseAuthReply({ ok: false, error: 'Not allowed' }, isIssuedToken)).toEqual({ ok: false, error: 'Not allowed' })
    expect(parseAuthReply({ ok: true, result: { token: 'not a jwt', expires_at: 1 } }, isIssuedToken)).toBeNull()
    expect(parseAuthReply({ ok: false }, isIssuedToken)).toBeNull()
  })
})
