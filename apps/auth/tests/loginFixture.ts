// What the login's tests share: a real PostgreSQL (the service's own test database, emptied
// before each test), only with TEST_AUTH_DATABASE_URL and TEST_AUTH_DATABASE_PASSWORD_FILE;
// skipped otherwise. The clock is the test's, so waits, expiries and the 30-second codes are exact.

import { afterAll, beforeAll, beforeEach, describe } from 'bun:test'
import { randomBytes } from 'node:crypto'
import type { ResolvedUser } from '@social-apis/contracts'
import { sql } from 'drizzle-orm'
import { openAuthDatabase, readPassword, type AuthDatabase } from '../src/db'
import { createLogin, Refused, type Login } from '../src/login'
import { hotp, stepAt } from '../src/totp'

export const PASSWORD = 'caballo bateria grapa correcta'
export const IP = '192.0.2.1'
export const AGENT = 'test'
export const ADMIN = '00000000-0000-4000-8000-000000000001'
export const ANA = '00000000-0000-4000-8000-000000000002'

export const person = (id: string, username: string, role: string, extra: Partial<ResolvedUser> = {}): ResolvedUser => ({
  id,
  username,
  name: username,
  role,
  is_default: false,
  disabled_at: null,
  created_at: new Date(0).toISOString(),
  settings: {},
  role_name: role,
  permissions: [],
  ...extra,
})

export const refusal = async (promise: Promise<unknown>) => {
  try {
    await promise
  } catch (error) {
    if (error instanceof Refused) return { code: error.code, retryAfter: error.retryAfter }
    throw error
  }
  throw new Error('It was not refused')
}

export const base32Decode = (text: string) => {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = 0
  let value = 0
  const out: number[] = []
  for (const char of text) {
    value = (value << 5) | alphabet.indexOf(char)
    bits += 5
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  return Buffer.from(out)
}

// The state of one test: a login over an empty database, with an administrator and Ana.
export type LoginFixture = ReturnType<typeof fixture>

const fixture = () => {
  const f = {
    db: undefined as unknown as AuthDatabase,
    login: undefined as unknown as Login,
    clock: 0,
    revoked: [] as string[],
    people: new Map<string, ResolvedUser>(),
    key: randomBytes(32),
    // A password chosen with a reset link (how anyone gets one, the first administrator too).
    givePassword: async (userId: string, password = PASSWORD) => {
      const { token } = await f.login.resetCreate({ user_id: userId, by: ADMIN })
      await f.login.resetUse({ token, password })
    },
    signIn: (username: string, password = PASSWORD, ip = IP) => f.login.login({ username, password, ip, agent: AGENT }),
    sessionToken: async (username: string) => {
      const result = await f.signIn(username)
      if (result.kind !== 'session') throw new Error('Expected a session')
      return result.session.token
    },
    // A secret the app would have: read back from the URI the service gave.
    setUpTotp: async (token: string) => {
      const { uri } = await f.login.totpBegin({ token })
      const secret = base32Decode(new URL(uri).searchParams.get('secret') ?? '')
      const { recovery_codes } = await f.login.totpConfirm({ token, code: hotp(secret, stepAt(f.clock)) })
      return { secret, recovery: recovery_codes }
    },
  }
  return f
}

export const loginSuite = (name: string, tests: (f: LoginFixture) => void) => {
  const url = process.env.TEST_AUTH_DATABASE_URL
  const run = url ? describe : describe.skip
  run(name, () => {
    const f = fixture()
    let close = async () => {}
    beforeAll(async () => {
      ;({ db: f.db, close } = await openAuthDatabase(url, readPassword(process.env.TEST_AUTH_DATABASE_PASSWORD_FILE)))
    })
    beforeEach(async () => {
      await f.db.execute(
        sql`TRUNCATE credentials, totp, recovery_codes, sessions, pending_logins, reset_tokens, login_attempts, pairing_codes, extension_tokens`,
      )
      f.clock = Date.UTC(2026, 11, 25, 12, 0, 0)
      f.revoked = []
      f.people.clear()
      f.people.set(ADMIN, person(ADMIN, 'admin', 'admin', { is_default: true }))
      f.people.set(ANA, person(ANA, 'ana', 'user'))
      f.login = createLogin({
        db: f.db,
        totpKey: f.key,
        now: () => f.clock,
        revoked: (id) => f.revoked.push(id),
        users: {
          lookup: async (username) => [...f.people.values()].find((each) => each.username.toLowerCase() === username.toLowerCase()) ?? null,
          resolve: async (id) => (id === null ? (f.people.get(ADMIN) ?? null) : (f.people.get(id) ?? null)),
        },
      })
    })
    afterAll(() => close())
    tests(f)
  })
}
