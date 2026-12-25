// The keys the auth service signs tokens with: Ed25519, made on starting and every day after,
// and only ever in this process's memory (the private part can't even be exported). The one
// before stays published a while after a new one comes, so the tokens it signed can still be
// checked until they expire; a restart makes new keys, and those who held tokens ask again.

import { randomBytes, randomUUID } from 'node:crypto'
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey } from 'jose'
import {
  AUTH_VERSION,
  mayHaveToken,
  TOKEN_ALGORITHM,
  TOKEN_ISSUER,
  TOKEN_TTL_S,
  type IssuedToken,
  type KeySet,
  type PublicKey,
  type TokenRequest,
} from '@social-apis/contracts'

type SigningKey = { kid: string; privateKey: CryptoKey; publicKey: PublicKey; createdAt: number; retiredAt: number | null }

export const ROTATE_MS = 24 * 60 * 60 * 1000
// Longer than a token lasts, so none outlives the key that checks it.
export const RETIRED_KEPT_MS = 2 * TOKEN_TTL_S * 1000

export class RefusedToken extends Error {}

const makeKey = async (at: number): Promise<SigningKey> => {
  const { privateKey, publicKey } = await generateKeyPair(TOKEN_ALGORITHM, { crv: 'Ed25519', extractable: false })
  const kid = randomBytes(12).toString('base64url')
  const { x } = await exportJWK(publicKey)
  if (!x) throw new Error('Could not read the new public key')
  return {
    kid,
    privateKey,
    publicKey: { kty: 'OKP', crv: 'Ed25519', x, kid, alg: TOKEN_ALGORITHM, use: 'sig' },
    createdAt: at,
    retiredAt: null,
  }
}

export const createIssuer = async ({ now = () => Date.now(), rotateMs = ROTATE_MS, retiredKeptMs = RETIRED_KEPT_MS } = {}) => {
  let keys: SigningKey[] = [await makeKey(now())]
  const current = () => keys[keys.length - 1]

  // A new key if the current one is old enough, and the retired ones dropped once no token
  // they signed can still be good. True if the published keys changed.
  const rotate = async (force = false) => {
    const at = now()
    const before = keys.length
    let changed = false
    if (force || at - current().createdAt >= rotateMs) {
      current().retiredAt = at
      keys = [...keys, await makeKey(at)]
      changed = true
    }
    keys = keys.filter((key) => key.retiredAt === null || at - key.retiredAt < retiredKeptMs)
    return changed || keys.length !== before
  }

  const keySet = (): KeySet => ({ v: AUTH_VERSION, keys: keys.map((key) => key.publicKey) })

  // A token for `requester` (who asked, as the bus says) to show `request.aud`.
  const issue = async (requester: string, request: TokenRequest): Promise<IssuedToken> => {
    if (!mayHaveToken(requester, request.aud)) throw new RefusedToken(`${requester} may not have a token for ${request.aud}`)
    const key = current()
    const issuedAt = Math.floor(now() / 1000)
    const expiresAt = issuedAt + TOKEN_TTL_S
    const jwt = new SignJWT({ azp: requester })
      .setProtectedHeader({ alg: TOKEN_ALGORITHM, kid: key.kid, typ: 'JWT' })
      .setIssuer(TOKEN_ISSUER)
      .setAudience(request.aud)
      .setIssuedAt(issuedAt)
      .setExpirationTime(expiresAt)
      .setJti(randomUUID())
    if (request.sub) jwt.setSubject(request.sub)
    return { token: await jwt.sign(key.privateKey), expires_at: expiresAt }
  }

  return { issue, keySet, rotate }
}

export type Issuer = Awaited<ReturnType<typeof createIssuer>>
