// Tokens between services: who a request comes from and on whose behalf, signed by the auth
// service (apps/auth) with Ed25519 and good for 5 minutes and one audience. A service checks
// them alone with the auth service's public keys, which it gets over the bus (asked for on
// connecting and on meeting a key it doesn't know, and published whenever they change).

import { createLocalJWKSet, decodeProtectedHeader, jwtVerify, type JWTVerifyGetKey } from 'jose'
import {
  AUTH_VERSION,
  isIssuedToken,
  isUserId,
  parseAuthReply,
  parseKeySet,
  subjects,
  TOKEN_ALGORITHM,
  TOKEN_ISSUER,
  TOKEN_TTL_S,
  type KeySet,
} from '@social-apis/contracts'
import type { Bus } from './bus'
import { errorMessage } from '@social-apis/runtime'

// The part of the bus tokens need (so tests can give a fake one).
export type TokenBus = Pick<Bus, 'service' | 'request' | 'subscribe' | 'onConnect'>

// Who a checked token says the request is for: a user, or nobody in particular (null), and
// which service asked for it.
export type TokenClaims = { sub: string | null; azp: string; jti: string }
export type Checked = { ok: true; claims: TokenClaims } | { ok: false; reason: string }

// A key not known is asked for (waiting out the floor if another was just asked for), but the
// same one not again for a while: a stream of made-up `kid`s can't flood the bus, and a good
// token is never refused just because the keys were asked for a moment before.
const SAME_KEY_AGAIN_MS = 5000
const ASK_FLOOR_MS = 250

// The id of the key that signed it (undefined: it doesn't say), or null if it isn't a token.
const kidOf = (token: string) => {
  try {
    return decodeProtectedHeader(token).kid
  } catch {
    return null
  }
}

// Signed by one of those keys, for this audience, still good, and with the claims it must have.
const verify = async (token: string, keys: JWTVerifyGetKey, { audience, now }: { audience: string; now: number }): Promise<Checked> => {
  try {
    const { payload } = await jwtVerify(token, keys, {
      issuer: TOKEN_ISSUER,
      audience,
      algorithms: [TOKEN_ALGORITHM],
      requiredClaims: ['exp', 'iat', 'jti', 'azp'],
      // Never one made to last longer than the auth service makes them.
      maxTokenAge: TOKEN_TTL_S + 30,
      clockTolerance: 5,
      currentDate: new Date(now),
    })
    const sub = payload.sub ?? null
    if (sub !== null && !isUserId(sub)) return { ok: false, reason: 'bad subject' }
    if (typeof payload.azp !== 'string' || typeof payload.jti !== 'string') return { ok: false, reason: 'bad claims' }
    return { ok: true, claims: { sub, azp: payload.azp, jti: payload.jti } }
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : 'invalid token' }
  }
}

export const createTokenVerifier = ({
  bus,
  audience,
  now = () => Date.now(),
  sleep = (ms: number) => Bun.sleep(ms),
}: {
  bus: TokenBus
  audience: string
  now?: () => number
  sleep?: (ms: number) => Promise<unknown>
}) => {
  let known: KeySet | null = null
  let keys: JWTVerifyGetKey | null = null
  let asking: Promise<void> | null = null
  const inFlight = () => asking
  let askedAt = -Infinity
  const tried = new Map<string, number>()

  const use = (set: KeySet) => {
    known = set
    keys = createLocalJWKSet({ keys: set.keys })
  }
  const ask = () =>
    (asking ??= bus
      .request(subjects.authKeysRequest, { v: AUTH_VERSION }, 3000)
      .then((answer) => {
        const set = parseKeySet(answer)
        if (set) use(set)
      })
      .catch(() => {})
      .finally(() => {
        askedAt = now()
        asking = null
      }))

  bus.subscribe(subjects.authKeys, (message) => {
    const set = parseKeySet(message.data)
    if (set) use(set)
  })
  bus.onConnect(() => void ask())

  const hasKey = (kid: string | undefined) => Boolean(kid && known?.keys.some((key) => key.kid === kid))

  // A key it doesn't have: asked for, unless it was a moment ago or someone is already asking.
  const fetchKey = async (kid: string) => {
    if (asking) {
      await asking
      return
    }
    if (now() - (tried.get(kid) ?? -Infinity) < SAME_KEY_AGAIN_MS) return
    if (tried.size > 100) tried.clear()
    tried.set(kid, now())
    const wait = ASK_FLOOR_MS - (now() - askedAt)
    if (wait > 0) await sleep(wait)
    // Read again: another call may have started asking while this one slept.
    const pending = inFlight()
    if (pending) await pending
    else if (!hasKey(kid)) await ask()
  }

  const check = async (token: string | null | undefined): Promise<Checked> => {
    if (!token) return { ok: false, reason: 'no token' }
    const kid = kidOf(token)
    if (kid === null) return { ok: false, reason: 'malformed token' }
    if (kid && !hasKey(kid)) await fetchKey(kid)
    if (!keys || !hasKey(kid)) return { ok: false, reason: 'unknown signing key' }
    return verify(token, keys, { audience, now: now() })
  }

  return {
    check,
    // Whether it has the auth service's keys (undefined: hasn't asked yet).
    ready: () => (known ? known.keys.length > 0 : undefined),
  }
}

export type TokenVerifier = ReturnType<typeof createTokenVerifier>

export class TokenError extends Error {}

// Kept until a minute before it expires, so a request never leaves with one about to.
const RENEW_BEFORE_MS = 60_000

// The tokens this service shows to others: asked to the auth service and kept while they're
// good. New keys (the auth service restarted) make it ask again.
export const createTokenSource = ({ bus, now = () => Date.now() }: { bus: TokenBus; now?: () => number }) => {
  const kept = new Map<string, { token: string; expiresAt: number }>()
  const pending = new Map<string, Promise<string>>()

  bus.subscribe(subjects.authKeys, () => kept.clear())

  const tokenFor = (audience: string, sub: string | null): Promise<string> => {
    const key = `${audience} ${sub ?? ''}`
    const have = kept.get(key)
    if (have && have.expiresAt - now() > RENEW_BEFORE_MS) return Promise.resolve(have.token)
    const waiting = pending.get(key)
    if (waiting) return waiting
    const asked = bus
      .request(subjects.authToken(bus.service), { v: AUTH_VERSION, aud: audience, sub }, 3000)
      .catch((error: unknown) => {
        throw new TokenError(`The auth service did not answer (${errorMessage(error)})`)
      })
      .then((answer) => {
        const reply = parseAuthReply(answer, isIssuedToken)
        if (!reply) throw new TokenError('The auth service answered something unexpected')
        if ('error' in reply) throw new TokenError(reply.error)
        kept.set(key, { token: reply.result.token, expiresAt: reply.result.expires_at * 1000 })
        return reply.result.token
      })
      .finally(() => pending.delete(key))
    pending.set(key, asked)
    return asked
  }

  return { tokenFor, forget: () => kept.clear() }
}

export type TokenSource = ReturnType<typeof createTokenSource>

// The header a token travels in.
export const bearer = (token: string) => `Bearer ${token}`
export const bearerToken = (header: string | null | undefined) => {
  const match = /^Bearer ([A-Za-z0-9_.-]{1,4000})$/.exec(header ?? '')
  return match ? match[1] : null
}
