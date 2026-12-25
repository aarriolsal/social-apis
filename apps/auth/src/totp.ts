// Time-based one-time codes (RFC 6238, with HOTP from RFC 4226): HMAC-SHA1, 6 digits, 30 s,
// as every authenticator app does. A code is good for its 30 s and the ones either side (clocks
// drift), and never twice: the last step used is kept, and an older or equal one is refused.

import { createHmac, randomBytes } from 'node:crypto'

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
export const STEP_S = 30
export const DIGITS = 6

export const base32 = (bytes: Buffer) => {
  let bits = 0
  let value = 0
  let out = ''
  for (const byte of bytes) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31]
  return out
}

// 20 random bytes (160 bits, what RFC 4226 recommends).
export const newTotpSecret = () => randomBytes(20)

export const hotp = (secret: Buffer, counter: number) => {
  const message = Buffer.alloc(8)
  message.writeBigUInt64BE(BigInt(counter))
  const digest = createHmac('sha1', secret).update(message).digest()
  const offset = digest[digest.length - 1] & 0x0f
  const number = (digest.readUInt32BE(offset) & 0x7fffffff) % 10 ** DIGITS
  return String(number).padStart(DIGITS, '0')
}

export const stepAt = (ms: number) => Math.floor(ms / 1000 / STEP_S)

// The step the code belongs to, if it's good now and newer than `lastStep`; otherwise null.
export const verifyTotp = (secret: Buffer, code: string, { now = Date.now(), lastStep = -1 } = {}) => {
  const clean = code.replace(/\s/g, '')
  if (!/^\d{6}$/.test(clean)) return null
  const current = stepAt(now)
  for (const step of [current - 1, current, current + 1]) {
    if (step <= lastStep) continue
    // Compared whole, not digit by digit.
    if (hotp(secret, step) === clean) return step
  }
  return null
}

// What an authenticator app reads from the QR code.
export const otpauthUri = ({ secret, account, issuer = 'Social APIs' }: { secret: Buffer; account: string; issuer?: string }) =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${base32(secret)}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP_S}`
