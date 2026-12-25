// The auth service on the bus: the tokens a service shows to another (short, signed with
// Ed25519, for one audience) and the public keys that check them. Version 1.
//
// Who asks for a token is told by the subject: each service may only publish on its own
// (rpc.auth.token.<service>, access.ts), and the bus knows who it is by its NKey. The keys
// are published on svc.auth.keys whenever they change and given on rpc.auth.keys to whoever
// asks; only public keys ever travel.

import { isCount, isObject, isText } from './validate'
import { isServiceName } from './subjects'

export const AUTH_VERSION = 1

// What the tokens say about themselves.
export const TOKEN_ISSUER = 'auth'
export const TOKEN_ALGORITHM = 'EdDSA'
export const TOKEN_TTL_S = 300

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isUserId = (value: unknown): value is string => typeof value === 'string' && UUID.test(value)

// A token for `aud` on behalf of user `sub` (null: nobody in particular, the app itself).
export type TokenRequest = { v: typeof AUTH_VERSION; aud: string; sub: string | null }
export type IssuedToken = { token: string; expires_at: number }
export type AuthReply<T> = { ok: true; result: T } | { ok: false; error: string }

// An Ed25519 public key as a JWK (RFC 8037), with the id tokens name it by.
export type PublicKey = { kty: 'OKP'; crv: 'Ed25519'; x: string; kid: string; alg: typeof TOKEN_ALGORITHM; use: 'sig' }
export type KeySet = { v: typeof AUTH_VERSION; keys: PublicKey[] }

const BASE64URL = /^[A-Za-z0-9_-]+$/
// A compact JWS: three base64url parts.
const JWT = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/

export const parseTokenRequest = (value: unknown): TokenRequest | null => {
  if (!isObject(value) || value.v !== AUTH_VERSION || !isServiceName(value.aud)) return null
  const sub = value.sub
  if (sub === null) return { v: AUTH_VERSION, aud: value.aud, sub: null }
  return isUserId(sub) ? { v: AUTH_VERSION, aud: value.aud, sub } : null
}

export const isIssuedToken = (value: unknown): value is IssuedToken =>
  isObject(value) && isText(value.token, 4000) && JWT.test(value.token) && isCount(value.expires_at)

export const isPublicKey = (value: unknown): value is PublicKey =>
  isObject(value) &&
  value.kty === 'OKP' &&
  value.crv === 'Ed25519' &&
  // 32 bytes in base64url, unpadded.
  typeof value.x === 'string' &&
  value.x.length === 43 &&
  BASE64URL.test(value.x) &&
  isText(value.kid, 64) &&
  BASE64URL.test(value.kid) &&
  value.alg === TOKEN_ALGORITHM &&
  value.use === 'sig'

// Only the public fields are kept: a key with `d` (the private part) is refused outright.
export const parseKeySet = (value: unknown): KeySet | null => {
  if (!isObject(value) || value.v !== AUTH_VERSION || !Array.isArray(value.keys) || value.keys.length > 10) return null
  if (value.keys.some((key) => isObject(key) && 'd' in key)) return null
  if (!value.keys.every(isPublicKey)) return null
  return {
    v: AUTH_VERSION,
    keys: value.keys.map(({ kty, crv, x, kid, alg, use }: PublicKey) => ({ kty, crv, x, kid, alg, use })),
  }
}

export const parseAuthReply = <T>(value: unknown, isResult: (result: unknown) => result is T): AuthReply<T> | null => {
  if (!isObject(value)) return null
  if (value.ok === true && isResult(value.result)) return { ok: true, result: value.result }
  if (value.ok === false && isText(value.error, 300)) return { ok: false, error: value.error }
  return null
}
