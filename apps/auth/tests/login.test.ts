// Against a real PostgreSQL (the service's own test database, emptied): only with
// TEST_AUTH_DATABASE_URL and TEST_AUTH_DATABASE_PASSWORD_FILE; skipped otherwise. The clock is
// the test's, so waits, expiries and the 30-second codes are exact.

import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { randomBytes } from 'node:crypto'
import type { ResolvedUser } from '@social-apis/contracts'
import { sql } from 'drizzle-orm'
import { openAuthDatabase, readPassword, type AuthDatabase } from '../src/db'
import { createLogin, LIMITS, Refused, type Login } from '../src/login'
import { answerLogin } from '../src/serveLogin'
import { hotp, stepAt } from '../src/totp'

const url = process.env.TEST_AUTH_DATABASE_URL
const run = url ? describe : describe.skip

const PASSWORD = 'caballo bateria grapa correcta'
const IP = '192.0.2.1'
const AGENT = 'test'

const person = (id: string, username: string, role: string, extra: Partial<ResolvedUser> = {}): ResolvedUser => ({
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

const refusal = async (promise: Promise<unknown>) => {
  try {
    await promise
  } catch (error) {
    if (error instanceof Refused) return { code: error.code, retryAfter: error.retryAfter }
    throw error
  }
  throw new Error('It was not refused')
}

run('the login', () => {
  let db: AuthDatabase
  let close: () => Promise<void>
  let login: Login
  let clock: number
  let revoked: string[]
  const key = randomBytes(32)
  const people = new Map<string, ResolvedUser>()
  const ADMIN = '00000000-0000-4000-8000-000000000001'
  const ANA = '00000000-0000-4000-8000-000000000002'

  beforeAll(async () => {
    ;({ db, close } = await openAuthDatabase(url, readPassword(process.env.TEST_AUTH_DATABASE_PASSWORD_FILE)))
  })
  beforeEach(async () => {
    await db.execute(
      sql`TRUNCATE credentials, totp, recovery_codes, sessions, pending_logins, reset_tokens, login_attempts, pairing_codes, extension_tokens`,
    )
    clock = Date.UTC(2026, 11, 25, 12, 0, 0)
    revoked = []
    people.clear()
    people.set(ADMIN, person(ADMIN, 'admin', 'admin', { is_default: true }))
    people.set(ANA, person(ANA, 'ana', 'user'))
    login = createLogin({
      db,
      totpKey: key,
      now: () => clock,
      revoked: (id) => revoked.push(id),
      users: {
        lookup: async (username) => [...people.values()].find((each) => each.username.toLowerCase() === username.toLowerCase()) ?? null,
        resolve: async (id) => (id === null ? (people.get(ADMIN) ?? null) : (people.get(id) ?? null)),
      },
    })
  })
  afterAll(() => close())

  // A password chosen with a reset link (how anyone gets one, the first administrator too).
  const givePassword = async (userId: string, password = PASSWORD) => {
    const { token } = await login.resetCreate({ user_id: userId, by: ADMIN })
    await login.resetUse({ token, password })
  }
  const signIn = (username: string, password = PASSWORD, ip = IP) => login.login({ username, password, ip, agent: AGENT })
  const sessionToken = async (username: string) => {
    const result = await signIn(username)
    if (result.kind !== 'session') throw new Error('Expected a session')
    return result.session.token
  }
  // A secret the app would have: read back from the URI the service gave.
  const setUpTotp = async (token: string) => {
    const { uri } = await login.totpBegin({ token })
    const secret = base32Decode(new URL(uri).searchParams.get('secret') ?? '')
    const { recovery_codes } = await login.totpConfirm({ token, code: hotp(secret, stepAt(clock)) })
    return { secret, recovery: recovery_codes }
  }

  test('nobody has a password at first; a reset link gives one, once', async () => {
    expect(await login.status()).toEqual({ setup_needed: true })
    const { token } = await login.resetCreate({ user_id: ADMIN, by: ADMIN })
    expect(await login.resetCheck({ token })).toEqual({ username: 'admin' })
    expect((await refusal(login.resetUse({ token, password: 'corta' }))).code).toBe('too_short')
    await login.resetUse({ token, password: PASSWORD })
    expect(await login.status()).toEqual({ setup_needed: false })
    expect(await login.resetCheck({ token })).toBeNull()
    expect((await refusal(login.resetUse({ token, password: PASSWORD }))).code).toBe('invalid_token')
  })

  test('a reset link expires in a day, and a newer one replaces it', async () => {
    const first = await login.resetCreate({ user_id: ANA, by: ADMIN })
    const second = await login.resetCreate({ user_id: ANA, by: ADMIN })
    expect(await login.resetCheck({ token: first.token })).toBeNull()
    clock += LIMITS.resetMs + 1
    expect(await login.resetCheck({ token: second.token })).toBeNull()
    // Only its hash is kept.
    const rows = await db.execute<{ token_hash: string }>(sql`SELECT token_hash FROM reset_tokens`)
    expect([...rows].some((row) => row.token_hash === second.token)).toBe(false)
  })

  test('the same answer for a wrong password and for nobody, and a disabled user can’t', async () => {
    await givePassword(ANA)
    expect((await refusal(signIn('ana', 'otra contraseña larga'))).code).toBe('invalid_credentials')
    expect((await refusal(signIn('nadie'))).code).toBe('invalid_credentials')
    people.set(ANA, { ...people.get(ANA)!, disabled_at: new Date(clock).toISOString() })
    expect((await refusal(signIn('ana'))).code).toBe('invalid_credentials')
  })

  test('a user without a second factor gets a session; it’s found by its token only', async () => {
    await givePassword(ANA)
    const token = await sessionToken('ANA')
    const info = await login.session({ token })
    expect(info).toMatchObject({ user_id: ANA, amr: ['pwd'], needs_totp: false })
    expect(await login.session({ token: token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A') })).toBeNull()
    const rows = await db.execute<{ token_hash: string }>(sql`SELECT token_hash FROM sessions`)
    expect([...rows].map((row) => row.token_hash)).not.toContain(token)
  })

  test('sessions end: unused for a day, after 30 days (7 for administrators), on signing out', async () => {
    await givePassword(ANA)
    const idle = await sessionToken('ana')
    clock += LIMITS.idleMs + 1
    expect(await login.session({ token: idle })).toBeNull()

    const kept = await sessionToken('ana')
    for (let day = 0; day < 29; day++) {
      clock += LIMITS.idleMs - 60_000
      expect(await login.session({ token: kept })).not.toBeNull()
    }
    clock += 2 * LIMITS.idleMs
    expect(await login.session({ token: kept })).toBeNull()

    const out = await sessionToken('ana')
    await login.logout({ token: out })
    expect(await login.session({ token: out })).toBeNull()
    expect(revoked).toContain(ANA)
  })

  test('an administrator without a second factor may only set it up, then needs it every time', async () => {
    await givePassword(ADMIN)
    const first = await signIn('admin')
    if (first.kind !== 'session') throw new Error('Expected a session')
    expect(first.session.needs_totp).toBe(true)
    expect(new Date(first.session.expires_at).getTime() - clock).toBe(LIMITS.adminSessionMs)
    const { secret, recovery } = await setUpTotp(first.session.token)
    expect(recovery).toHaveLength(10)
    expect(await login.session({ token: first.session.token })).toMatchObject({ amr: ['pwd', 'otp'], needs_totp: false })

    const next = await signIn('admin')
    expect(next.kind).toBe('totp')
    if (next.kind !== 'totp') return
    clock += 30_000
    const code = hotp(secret, stepAt(clock))
    const session = await login.loginTotp({ pending: next.pending, code, ip: IP, agent: AGENT })
    expect(session.needs_totp).toBe(false)
    // The pending step is used up, and the same code doesn't work again.
    expect((await refusal(login.loginTotp({ pending: next.pending, code, ip: IP, agent: AGENT }))).code).toBe('expired')
    const again = await signIn('admin')
    if (again.kind !== 'totp') throw new Error('Expected the second step')
    expect((await refusal(login.loginTotp({ pending: again.pending, code, ip: IP, agent: AGENT }))).code).toBe('invalid_code')
  })

  test('the second step: five wrong codes and it’s gone; five minutes and it’s gone', async () => {
    await givePassword(ADMIN)
    const { secret } = await setUpTotp(await sessionToken('admin'))
    const step = await signIn('admin')
    if (step.kind !== 'totp') throw new Error('Expected the second step')
    for (let i = 0; i < LIMITS.pendingFailures; i++)
      expect((await refusal(login.loginTotp({ pending: step.pending, code: '000000', ip: IP, agent: AGENT }))).code).toBe('invalid_code')
    clock += 60_000
    const good = hotp(secret, stepAt(clock))
    expect((await refusal(login.loginTotp({ pending: step.pending, code: good, ip: IP, agent: AGENT }))).code).toBe('expired')

    clock += 15 * 60_000
    const late = await signIn('admin')
    if (late.kind !== 'totp') throw new Error('Expected the second step')
    clock += LIMITS.pendingMs + 1
    expect((await refusal(login.loginTotp({ pending: late.pending, code: hotp(secret, stepAt(clock)), ip: IP, agent: AGENT }))).code).toBe(
      'expired',
    )
  })

  test('a recovery code works once, however it’s typed', async () => {
    await givePassword(ADMIN)
    const { recovery } = await setUpTotp(await sessionToken('admin'))
    const step = await signIn('admin')
    if (step.kind !== 'totp') throw new Error('Expected the second step')
    await login.loginTotp({ pending: step.pending, recovery: recovery[0].toUpperCase().replace('-', ''), ip: IP, agent: AGENT })
    const again = await signIn('admin')
    if (again.kind !== 'totp') throw new Error('Expected the second step')
    expect((await refusal(login.loginTotp({ pending: again.pending, recovery: recovery[0], ip: IP, agent: AGENT }))).code).toBe(
      'invalid_code',
    )
  })

  test('the same code at the same moment from two places: only one gets in', async () => {
    await givePassword(ADMIN)
    const { secret } = await setUpTotp(await sessionToken('admin'))
    clock += 30_000
    const a = await signIn('admin')
    const b = await signIn('admin')
    if (a.kind !== 'totp' || b.kind !== 'totp') throw new Error('Expected the second step')
    const code = hotp(secret, stepAt(clock))
    const results = await Promise.allSettled([
      login.loginTotp({ pending: a.pending, code, ip: IP, agent: AGENT }),
      login.loginTotp({ pending: b.pending, code, ip: IP, agent: AGENT }),
    ])
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
  })

  test('five failures for a username: a wait that grows; the address limit too', async () => {
    await givePassword(ANA)
    for (let i = 0; i < LIMITS.userFailures; i++) await refusal(signIn('ana', 'no es la contraseña'))
    const waited = await refusal(signIn('ana'))
    expect(waited).toEqual({ code: 'too_many_attempts', retryAfter: 30 })
    clock += 31_000
    await refusal(signIn('ana', 'no es la contraseña'))
    expect((await refusal(signIn('ana'))).retryAfter).toBe(60)
    clock += 61_000
    expect((await signIn('ana')).kind).toBe('session')

    // Another address, many usernames: 20 a minute.
    for (let i = 0; i < LIMITS.ipPerMinute; i++) await refusal(signIn(`nadie${i}`, PASSWORD, '198.51.100.7'))
    expect((await refusal(signIn('ana', PASSWORD, '198.51.100.7'))).code).toBe('too_many_attempts')
    expect((await signIn('ana', PASSWORD, '203.0.113.9')).kind).toBe('session')
  })

  test('a new password ends the other sessions; a reset ends all of them', async () => {
    await givePassword(ANA)
    const mine = await sessionToken('ana')
    const other = await sessionToken('ana')
    expect((await refusal(login.changePassword({ token: mine, current: 'mal', next: 'nueva contraseña larga' }))).code).toBe(
      'invalid_credentials',
    )
    expect((await refusal(login.changePassword({ token: mine, current: PASSWORD, next: 'ana es ana ana' }))).code).toBe('like_username')
    await login.changePassword({ token: mine, current: PASSWORD, next: 'nueva contraseña larga' })
    expect(await login.session({ token: mine })).not.toBeNull()
    expect(await login.session({ token: other })).toBeNull()

    await givePassword(ANA, 'otra contraseña distinta')
    expect(await login.session({ token: mine })).toBeNull()
    expect((await refusal(signIn('ana', 'nueva contraseña larga'))).code).toBe('invalid_credentials')
  })

  test('an administrator removes someone’s second factor; deleting a user leaves nothing', async () => {
    await givePassword(ADMIN)
    const token = await sessionToken('admin')
    await setUpTotp(token)
    expect((await login.usersStatus({ ids: [ADMIN, ANA] }))[ADMIN]).toEqual({ password: true, totp: true })
    await login.totpRemove({ user_id: ADMIN })
    expect(await login.session({ token })).toBeNull()
    const again = await signIn('admin')
    expect(again.kind === 'session' && again.session.needs_totp).toBe(true)

    await login.userDeleted(ADMIN)
    for (const table of ['credentials', 'totp', 'recovery_codes', 'sessions', 'reset_tokens'])
      expect([...(await db.execute(sql.raw(`SELECT 1 FROM ${table}`)))]).toHaveLength(0)
  })

  test('disabled or made administrator: the events change their sessions', async () => {
    await givePassword(ANA)
    const token = await sessionToken('ana')
    people.set(ANA, { ...people.get(ANA)!, role: 'admin' })
    await login.userChanged(ANA)
    expect(await login.session({ token })).toMatchObject({ needs_totp: true })
    people.set(ANA, { ...people.get(ANA)!, disabled_at: new Date(clock).toISOString() })
    await login.userChanged(ANA)
    expect(await login.session({ token })).toBeNull()
  })

  test('the TOTP secret is encrypted for its user', async () => {
    await givePassword(ANA)
    const token = await sessionToken('ana')
    const { uri } = await login.totpBegin({ token })
    const plain = new URL(uri).searchParams.get('secret')
    const [row] = await db.execute<{ secret: string }>(sql`SELECT secret FROM totp`)
    expect(row.secret).not.toContain(plain)
    expect((await refusal(login.totpConfirm({ token, code: '123456' }))).code).toBe('invalid_code')
  })

  test('proving who one is again: the password, and the code if they have a second factor', async () => {
    await givePassword(ANA)
    const token = await sessionToken('ana')
    expect((await login.session({ token }))?.reauth_at).toBeNull()
    expect((await refusal(login.confirm({ token, password: 'no es esta' }))).code).toBe('invalid_credentials')
    await login.confirm({ token, password: PASSWORD })
    expect((await login.session({ token }))?.reauth_at).toBe(new Date(clock).toISOString())

    const { secret } = await setUpTotp(token)
    clock += 30_000
    expect((await refusal(login.confirm({ token, password: PASSWORD }))).code).toBe('invalid_code')
    await login.confirm({ token, password: PASSWORD, code: hotp(secret, stepAt(clock)) })
    // Guessing through it counts as failed sign-ins.
    for (let i = 0; i < LIMITS.userFailures; i++) await refusal(login.confirm({ token, password: `mal ${i}` }))
    expect((await refusal(login.confirm({ token, password: PASSWORD }))).code).toBe('too_many_attempts')
  })

  test('one’s own second factor off: password and code; never for an administrator', async () => {
    await givePassword(ANA)
    const token = await sessionToken('ana')
    expect((await refusal(login.totpDisable({ token, password: PASSWORD, code: '123456' }))).code).toBe('totp_missing')
    const { secret } = await setUpTotp(token)
    clock += 30_000
    expect((await refusal(login.totpDisable({ token, password: PASSWORD, code: '000000' }))).code).toBe('invalid_code')
    clock += 30_000
    await login.totpDisable({ token, password: PASSWORD, code: hotp(secret, stepAt(clock)) })
    expect((await login.usersStatus({ ids: [ANA] }))[ANA].totp).toBe(false)
    expect((await signIn('ana')).kind).toBe('session')

    await givePassword(ADMIN)
    const adminToken = await sessionToken('admin')
    const admin = await setUpTotp(adminToken)
    clock += 30_000
    expect(
      (await refusal(login.totpDisable({ token: adminToken, password: PASSWORD, code: hotp(admin.secret, stepAt(clock)) }))).code,
    ).toBe('totp_required')
  })

  test('your sessions: listed without tokens, one ended, or all the others; never someone else’s', async () => {
    await givePassword(ANA)
    await givePassword(ADMIN)
    const mine = await sessionToken('ana')
    const other = await sessionToken('ana')
    const list = await login.sessionsList({ token: mine })
    expect(list).toHaveLength(2)
    expect(list.filter((each) => each.current)).toHaveLength(1)
    expect(JSON.stringify(list)).not.toContain(mine)
    const otherId = list.find((each) => !each.current)!.id
    // Not from someone else's session.
    const adminFirst = await signIn('admin')
    if (adminFirst.kind !== 'session') throw new Error('Expected a session')
    expect((await refusal(login.sessionsRevoke({ token: adminFirst.session.token, id: otherId }))).code).toBe('not_found')
    await login.sessionsRevoke({ token: mine, id: otherId })
    expect(await login.session({ token: other })).toBeNull()
    const third = await sessionToken('ana')
    await login.sessionsRevoke({ token: mine, others: true })
    expect(await login.session({ token: third })).toBeNull()
    expect(await login.session({ token: mine })).not.toBeNull()
    await login.sessionsRevokeUser({ user_id: ANA })
    expect(await login.session({ token: mine })).toBeNull()
  })

  test('pairing the extension: a code once, for 10 minutes; its token only says whose it is', async () => {
    await givePassword(ANA)
    const token = await sessionToken('ana')
    const { code } = await login.pairCreate({ token })
    expect(code).toMatch(/^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/)
    const paired = await login.pairUse({ code: code.toLowerCase().replace('-', ''), ip: IP, agent: 'Firefox' })
    expect(paired.token).toMatch(/^ext_[A-Za-z0-9_-]{43}$/)
    expect(paired.user_id).toBe(ANA)
    expect((await refusal(login.pairUse({ code, ip: IP, agent: 'Firefox' }))).code).toBe('invalid_code')
    expect(await login.extension({ token: paired.token })).toMatchObject({ user_id: ANA })
    const list = await login.extensionsList({ token })
    expect(list).toHaveLength(1)
    expect(JSON.stringify(list)).not.toContain(paired.token)
    await login.extensionRevoke({ token, id: list[0].id })
    expect(await login.extension({ token: paired.token })).toBeNull()

    const late = await login.pairCreate({ token })
    clock += LIMITS.pairingMs + 1
    expect((await refusal(login.pairUse({ code: late.code, ip: IP, agent: '' }))).code).toBe('invalid_code')
    // Guessing: 20 a minute.
    for (let i = 0; i < LIMITS.ipPerMinute; i++) await refusal(login.pairUse({ code: 'AAAA-AAAA', ip: '198.51.100.9', agent: '' }))
    expect((await refusal(login.pairUse({ code: 'AAAA-AAAA', ip: '198.51.100.9', agent: '' }))).code).toBe('too_many_attempts')
    // Five failures in all make everyone wait (it's a code, not a person); later it works.
    clock += LIMITS.maxWaitMs + 1
    // Deleting the user takes their extensions too.
    const again = await login.pairUse({ code: (await login.pairCreate({ token })).code, ip: IP, agent: '' })
    await login.userDeleted(ANA)
    expect(await login.extension({ token: again.token })).toBeNull()
  })

  test('over the bus: malformed requests and refusals are codes; nothing secret in an error', async () => {
    expect(await answerLogin(login, 'login', { v: 1, username: 'ana' })).toEqual({ ok: false, error: 'invalid_request' })
    expect(await answerLogin(login, 'login', { username: 'ana', password: 'x', ip: IP, agent: AGENT })).toEqual({
      ok: false,
      error: 'invalid_request',
    })
    expect(await answerLogin(login, 'login', { v: 1, username: 'ana', password: 'x', ip: IP, agent: AGENT })).toEqual({
      ok: false,
      error: 'invalid_credentials',
    })
    expect(await answerLogin(login, 'session', { v: 1, token: 'short' })).toEqual({ ok: false, error: 'invalid_request' })
    expect(await answerLogin(login, 'status', { v: 1 })).toEqual({ ok: true, result: { setup_needed: true } })
  })
})

const base32Decode = (text: string) => {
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
