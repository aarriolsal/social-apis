// The small pieces of cryptography the login needs, each with Node's own crypto: random
// tokens (shown once, stored only as their SHA-256), AES-256-GCM for the TOTP secrets (the key
// is a secret file, never in the database), and comparisons that take the same time.

import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'

// 256 bits: a session, a reset link, a pending second step.
export const newToken = () => randomBytes(32).toString('base64url')

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

export const sameText = (a: string, b: string) => {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

// The key the TOTP secrets are encrypted with: 32 bytes, as 64 hex characters in its file.
export const readKey = (path: string) => {
  const hex = readFileSync(path, 'utf8').trim()
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error(`${path} is not a 32-byte hex key`)
  return Buffer.from(hex, 'hex')
}

// iv (12 bytes) · tag (16) · ciphertext, in base64. `context` is bound to it (the user's id):
// a secret moved to another user doesn't decrypt.
export const encrypt = (key: Buffer, plain: Buffer, context: string) => {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(Buffer.from(context))
  const body = Buffer.concat([cipher.update(plain), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64')
}

export const decrypt = (key: Buffer, sealed: string, context: string) => {
  const raw = Buffer.from(sealed, 'base64')
  const decipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12))
  decipher.setAAD(Buffer.from(context))
  decipher.setAuthTag(raw.subarray(12, 28))
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()])
}
