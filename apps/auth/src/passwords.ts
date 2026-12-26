// What a password must be (NIST SP 800-63B): at least 12 characters, no rules about upper
// case or symbols, but not a common one, not the username, and not one character repeated.
// Stored with Argon2id (Bun.password), never in the clear.

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

export const MIN_LENGTH = 12
export const MAX_LENGTH = 256

const COMMON = new Set(
  readFileSync(resolve(import.meta.dir, '../data/common-passwords.txt'), 'utf8')
    .split('\n')
    .filter((line) => line && !line.startsWith('#')),
)

export type PasswordProblem = 'too_short' | 'too_long' | 'too_common' | 'like_username'

export const passwordProblem = (password: string, username: string): PasswordProblem | null => {
  const length = Array.from(password).length
  if (length < MIN_LENGTH) return 'too_short'
  if (length > MAX_LENGTH) return 'too_long'
  const lower = password.toLowerCase()
  if (COMMON.has(lower) || new Set(lower).size <= 2) return 'too_common'
  if (username.length >= 3 && lower.includes(username.toLowerCase())) return 'like_username'
  return null
}

export const hashPassword = (password: string) => Bun.password.hash(password, { algorithm: 'argon2id' })
export const checkPassword = (password: string, hash: string) => Bun.password.verify(password, hash)

// Checked when there's no user or no password, so a wrong username takes as long as a wrong
// password (nobody learns who exists by timing).
let dummy: Promise<string> | null = null
export const checkNothing = async (password: string) => {
  dummy ??= hashPassword(`not a password ${Math.random()}`)
  await checkPassword(password, await dummy)
  return false
}
