import { describe, expect, test } from 'bun:test'
import { SignJWT, generateKeyPair } from 'jose'
import { subjects, TOKEN_TTL_S, parseTokenRequest, tokenRequester } from '@social-apis/contracts'
import { createTokenSource, createTokenVerifier, TokenError, type TokenBus } from '@social-apis/service-kit'
import { createIssuer, RefusedToken, type Issuer } from '../src/keys'

const USER = '0b8e3a52-3f1e-4c55-9d43-8f8d5d1b2c3a'

// A bus in memory with the auth service on it, as apps/auth/src/index.ts answers.
const busWith = (issuer: Issuer, service = 'gateway') => {
  const handlers = new Map<string, ((message: { subject: string; data: unknown; respond: (a: unknown) => void }) => void)[]>()
  let keyRequests = 0
  const bus: TokenBus = {
    service,
    request: async (subject, data) => {
      if (subject === subjects.authKeysRequest) {
        keyRequests++
        return issuer.keySet()
      }
      const requester = tokenRequester(subject)
      const request = parseTokenRequest(data)
      if (!requester || !request) return { ok: false, error: 'Not a valid token request' }
      return issuer.issue(requester, request).then(
        (result) => ({ ok: true, result }),
        (error: Error) => ({ ok: false, error: error.message }),
      )
    },
    subscribe: (subject, handler) => {
      handlers.set(subject, [...(handlers.get(subject) ?? []), handler])
      return () => {}
    },
    onConnect: () => {},
  }
  const publish = (subject: string, data: unknown) => {
    for (const handler of handlers.get(subject) ?? []) handler({ subject, data, respond: () => {} })
  }
  return { bus, publish, keyRequests: () => keyRequests }
}

const setup = async () => {
  let clock = Date.parse('2026-12-25T12:00:00Z')
  const now = () => clock
  const issuer = await createIssuer({ now })
  const net = busWith(issuer)
  const advance = (ms: number) => (clock += ms)
  const verifier = createTokenVerifier({ bus: net.bus, audience: 'x', now, sleep: async (ms) => advance(ms) })
  return { issuer, net, verifier, now, advance }
}

describe('tokens between services', () => {
  test('a token for a service is good there, with its user and who asked', async () => {
    const { issuer, verifier } = await setup()
    const { token, expires_at } = await issuer.issue('gateway', { v: 1, aud: 'x', sub: USER })
    const checked = await verifier.check(token)
    expect(checked.ok && checked.claims.sub).toBe(USER)
    expect(checked.ok && checked.claims.azp).toBe('gateway')
    expect(expires_at - Date.parse('2026-12-25T12:00:00Z') / 1000).toBe(TOKEN_TTL_S)
  })

  test('on behalf of nobody in particular', async () => {
    const { issuer, verifier } = await setup()
    const checked = await verifier.check((await issuer.issue('gateway', { v: 1, aud: 'x', sub: null })).token)
    expect(checked.ok && checked.claims.sub).toBeNull()
  })

  test('another service’s token is refused', async () => {
    const { issuer, verifier } = await setup()
    const checked = await verifier.check((await issuer.issue('gateway', { v: 1, aud: 'tiktok', sub: USER })).token)
    expect(checked.ok).toBe(false)
  })

  test('an expired one is refused', async () => {
    const { issuer, verifier, advance } = await setup()
    const { token } = await issuer.issue('gateway', { v: 1, aud: 'x', sub: USER })
    advance((TOKEN_TTL_S + 10) * 1000)
    expect((await verifier.check(token)).ok).toBe(false)
  })

  test('a changed one is refused', async () => {
    const { issuer, verifier } = await setup()
    const { token } = await issuer.issue('gateway', { v: 1, aud: 'x', sub: USER })
    const [header, payload, signature] = token.split('.')
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString())
    const other = Buffer.from(JSON.stringify({ ...claims, sub: '11111111-1111-4111-8111-111111111111' })).toString('base64url')
    expect((await verifier.check(`${header}.${other}.${signature}`)).ok).toBe(false)
  })

  test('one signed with another key, even naming a known key, is refused', async () => {
    const { issuer, verifier } = await setup()
    const kid = issuer.keySet().keys[0].kid
    const { privateKey } = await generateKeyPair('EdDSA', { crv: 'Ed25519' })
    const forged = await new SignJWT({ azp: 'gateway' })
      .setProtectedHeader({ alg: 'EdDSA', kid })
      .setIssuer('auth')
      .setAudience('x')
      .setSubject(USER)
      .setIssuedAt()
      .setExpirationTime('5m')
      .setJti('j')
      .sign(privateKey)
    expect((await verifier.check(forged)).ok).toBe(false)
  })

  test('«alg: none» and a shared-secret algorithm are refused', async () => {
    const { issuer, verifier } = await setup()
    const key = issuer.keySet().keys[0]
    const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
    const claims = { iss: 'auth', aud: 'x', sub: USER, azp: 'gateway', jti: 'j', iat: 1798200000, exp: 1798200300 }
    expect((await verifier.check(`${part({ alg: 'none', kid: key.kid })}.${part(claims)}.`)).ok).toBe(false)
    // Signed with the public key as an HMAC secret (the classic confusion).
    const hs = await new SignJWT(claims).setProtectedHeader({ alg: 'HS256', kid: key.kid }).sign(new TextEncoder().encode(key.x))
    expect((await verifier.check(hs)).ok).toBe(false)
  })

  test('nothing, or not a token, is refused', async () => {
    const { verifier } = await setup()
    for (const token of [null, undefined, '', 'abc', 'a.b.c']) expect((await verifier.check(token)).ok).toBe(false)
  })

  test('only the gateway gets tokens, and never for itself or the auth service', async () => {
    const { issuer } = await setup()
    await expect(issuer.issue('x', { v: 1, aud: 'tiktok', sub: null })).rejects.toThrow(RefusedToken)
    await expect(issuer.issue('gateway', { v: 1, aud: 'auth', sub: null })).rejects.toThrow(RefusedToken)
    await expect(issuer.issue('gateway', { v: 1, aud: 'gateway', sub: null })).rejects.toThrow(RefusedToken)
  })

  test('the published keys are public only', async () => {
    const { issuer } = await setup()
    for (const key of issuer.keySet().keys) expect(Object.keys(key).sort()).toEqual(['alg', 'crv', 'kid', 'kty', 'use', 'x'])
  })
})

describe('rotating the keys', () => {
  test('a token signed before a rotation is still good until it expires', async () => {
    const { issuer, verifier, net, advance } = await setup()
    const before = await issuer.issue('gateway', { v: 1, aud: 'x', sub: USER })
    expect((await verifier.check(before.token)).ok).toBe(true)
    advance(60_000)
    expect(await issuer.rotate(true)).toBe(true)
    net.publish(subjects.authKeys, issuer.keySet())
    expect(issuer.keySet().keys).toHaveLength(2)
    expect((await verifier.check(before.token)).ok).toBe(true)
    // One signed with the new key: known from what was published, without asking.
    const asked = net.keyRequests()
    expect((await verifier.check((await issuer.issue('gateway', { v: 1, aud: 'x', sub: USER })).token)).ok).toBe(true)
    expect(net.keyRequests()).toBe(asked)
  })

  test('the old key goes once no token it signed can be good', async () => {
    const { issuer, advance } = await setup()
    await issuer.rotate(true)
    advance(TOKEN_TTL_S * 1000)
    await issuer.rotate()
    expect(issuer.keySet().keys).toHaveLength(2)
    advance(TOKEN_TTL_S * 1000 + 1)
    expect(await issuer.rotate()).toBe(true)
    expect(issuer.keySet().keys).toHaveLength(1)
  })

  test('a new key nobody announced is asked for, but a made-up one not over and over', async () => {
    const { issuer, verifier, net, advance, now } = await setup()
    await verifier.check((await issuer.issue('gateway', { v: 1, aud: 'x', sub: USER })).token)
    await issuer.rotate(true)
    const asked = net.keyRequests()
    expect((await verifier.check((await issuer.issue('gateway', { v: 1, aud: 'x', sub: USER })).token)).ok).toBe(true)
    expect(net.keyRequests()).toBe(asked + 1)
    const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
    const madeUp = `${part({ alg: 'EdDSA', kid: 'nope' })}.${part({ sub: USER })}.c2ln`
    advance(1000)
    for (let i = 0; i < 20; i++) expect((await verifier.check(madeUp)).ok).toBe(false)
    expect(net.keyRequests()).toBe(asked + 2)
    // Made-up ones one after another: one ask each, but never more than four a second.
    const start = now()
    for (let i = 0; i < 20; i++) await verifier.check(`${part({ alg: 'EdDSA', kid: `nope${i}` })}.${part({ sub: USER })}.c2ln`)
    expect(net.keyRequests()).toBe(asked + 22)
    expect(now() - start).toBeGreaterThanOrEqual(19 * 250)
    advance(6000)
    await verifier.check(madeUp)
    expect(net.keyRequests()).toBe(asked + 23)
  })
})

describe('the tokens a service keeps', () => {
  test('kept while good, asked again near the end, one request for many at once', async () => {
    let clock = Date.parse('2026-12-25T12:00:00Z')
    const issuer = await createIssuer({ now: () => clock })
    const net = busWith(issuer)
    let asked = 0
    const counting: TokenBus = { ...net.bus, request: (subject, data, ms) => (asked++, net.bus.request(subject, data, ms)) }
    const source = createTokenSource({ bus: counting, now: () => clock })
    const [a, b] = await Promise.all([source.tokenFor('x', USER), source.tokenFor('x', USER)])
    expect(a).toBe(b)
    expect(asked).toBe(1)
    expect(await source.tokenFor('x', USER)).toBe(a)
    expect(await source.tokenFor('x', null)).not.toBe(a)
    expect(asked).toBe(2)
    clock += (TOKEN_TTL_S - 59) * 1000
    expect(await source.tokenFor('x', USER)).not.toBe(a)
    expect(asked).toBe(3)
  })

  test('new keys from the auth service make it ask again', async () => {
    const issuer = await createIssuer()
    const net = busWith(issuer)
    const source = createTokenSource({ bus: net.bus })
    const first = await source.tokenFor('x', USER)
    net.publish(subjects.authKeys, issuer.keySet())
    expect(await source.tokenFor('x', USER)).not.toBe(first)
  })

  test('a refusal or no answer is a TokenError', async () => {
    const issuer = await createIssuer()
    await expect(createTokenSource({ bus: busWith(issuer, 'x').bus }).tokenFor('tiktok', null)).rejects.toThrow(TokenError)
    const silent: TokenBus = { ...busWith(issuer).bus, request: () => Promise.reject(new Error('TIMEOUT')) }
    await expect(createTokenSource({ bus: silent }).tokenFor('x', null)).rejects.toThrow('did not answer')
  })
})
