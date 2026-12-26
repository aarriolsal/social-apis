// Against a real PostgreSQL, only with TEST_AUTH_DATABASE_URL (see loginFixture.ts).

import { expect, test } from 'bun:test'
import { ADMIN, AGENT, ANA, IP, PASSWORD, loginSuite, refusal } from './loginFixture'
import { LIMITS } from '../src/login'

import { hotp, stepAt } from '../src/totp'
import { sql } from 'drizzle-orm'

loginSuite('login', (f) => {
  test('the same answer for a wrong password and for nobody, and a disabled user can’t', async () => {
    await f.givePassword(ANA)
    expect((await refusal(f.signIn('ana', 'otra contraseña larga'))).code).toBe('invalid_credentials')
    expect((await refusal(f.signIn('nadie'))).code).toBe('invalid_credentials')
    f.people.set(ANA, { ...f.people.get(ANA)!, disabled_at: new Date(f.clock).toISOString() })
    expect((await refusal(f.signIn('ana'))).code).toBe('invalid_credentials')
  })

  test('a user without a second factor gets a session; it’s found by its token only', async () => {
    await f.givePassword(ANA)
    const token = await f.sessionToken('ANA')
    const info = await f.login.session({ token })
    expect(info).toMatchObject({ user_id: ANA, amr: ['pwd'], needs_totp: false })
    expect(await f.login.session({ token: token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A') })).toBeNull()
    const rows = await f.db.execute<{ token_hash: string }>(sql`SELECT token_hash FROM sessions`)
    expect([...rows].map((row) => row.token_hash)).not.toContain(token)
  })

  test('sessions end: unused for a day, after 30 days (7 for administrators), on signing out', async () => {
    await f.givePassword(ANA)
    const idle = await f.sessionToken('ana')
    f.clock += LIMITS.idleMs + 1
    expect(await f.login.session({ token: idle })).toBeNull()

    const kept = await f.sessionToken('ana')
    for (let day = 0; day < 29; day++) {
      f.clock += LIMITS.idleMs - 60_000
      expect(await f.login.session({ token: kept })).not.toBeNull()
    }
    f.clock += 2 * LIMITS.idleMs
    expect(await f.login.session({ token: kept })).toBeNull()

    const out = await f.sessionToken('ana')
    await f.login.logout({ token: out })
    expect(await f.login.session({ token: out })).toBeNull()
    expect(f.revoked).toContain(ANA)
  })

  test('an administrator without a second factor may only set it up, then needs it every time', async () => {
    await f.givePassword(ADMIN)
    const first = await f.signIn('admin')
    if (first.kind !== 'session') throw new Error('Expected a session')
    expect(first.session.needs_totp).toBe(true)
    expect(new Date(first.session.expires_at).getTime() - f.clock).toBe(LIMITS.adminSessionMs)
    const { secret, recovery } = await f.setUpTotp(first.session.token)
    expect(recovery).toHaveLength(10)
    expect(await f.login.session({ token: first.session.token })).toMatchObject({ amr: ['pwd', 'otp'], needs_totp: false })

    const next = await f.signIn('admin')
    expect(next.kind).toBe('totp')
    if (next.kind !== 'totp') return
    f.clock += 30_000
    const code = hotp(secret, stepAt(f.clock))
    const session = await f.login.loginTotp({ pending: next.pending, code, ip: IP, agent: AGENT })
    expect(session.needs_totp).toBe(false)
    // The pending step is used up, and the same code doesn't work again.
    expect((await refusal(f.login.loginTotp({ pending: next.pending, code, ip: IP, agent: AGENT }))).code).toBe('expired')
    const again = await f.signIn('admin')
    if (again.kind !== 'totp') throw new Error('Expected the second step')
    expect((await refusal(f.login.loginTotp({ pending: again.pending, code, ip: IP, agent: AGENT }))).code).toBe('invalid_code')
  })

  test('the second step: five wrong codes and it’s gone; five minutes and it’s gone', async () => {
    await f.givePassword(ADMIN)
    const { secret } = await f.setUpTotp(await f.sessionToken('admin'))
    const step = await f.signIn('admin')
    if (step.kind !== 'totp') throw new Error('Expected the second step')
    for (let i = 0; i < LIMITS.pendingFailures; i++)
      expect((await refusal(f.login.loginTotp({ pending: step.pending, code: '000000', ip: IP, agent: AGENT }))).code).toBe('invalid_code')
    f.clock += 60_000
    const good = hotp(secret, stepAt(f.clock))
    expect((await refusal(f.login.loginTotp({ pending: step.pending, code: good, ip: IP, agent: AGENT }))).code).toBe('expired')

    f.clock += 15 * 60_000
    const late = await f.signIn('admin')
    if (late.kind !== 'totp') throw new Error('Expected the second step')
    f.clock += LIMITS.pendingMs + 1
    expect(
      (await refusal(f.login.loginTotp({ pending: late.pending, code: hotp(secret, stepAt(f.clock)), ip: IP, agent: AGENT }))).code,
    ).toBe('expired')
  })

  test('a new password ends the other sessions; a reset ends all of them', async () => {
    await f.givePassword(ANA)
    const mine = await f.sessionToken('ana')
    const other = await f.sessionToken('ana')
    expect((await refusal(f.login.changePassword({ token: mine, current: 'mal', next: 'nueva contraseña larga' }))).code).toBe(
      'invalid_credentials',
    )
    expect((await refusal(f.login.changePassword({ token: mine, current: PASSWORD, next: 'ana es ana ana' }))).code).toBe('like_username')
    await f.login.changePassword({ token: mine, current: PASSWORD, next: 'nueva contraseña larga' })
    expect(await f.login.session({ token: mine })).not.toBeNull()
    expect(await f.login.session({ token: other })).toBeNull()

    await f.givePassword(ANA, 'otra contraseña distinta')
    expect(await f.login.session({ token: mine })).toBeNull()
    expect((await refusal(f.signIn('ana', 'nueva contraseña larga'))).code).toBe('invalid_credentials')
  })

  test('disabled or made administrator: the events change their sessions', async () => {
    await f.givePassword(ANA)
    const token = await f.sessionToken('ana')
    f.people.set(ANA, { ...f.people.get(ANA)!, role: 'admin' })
    await f.login.userChanged(ANA)
    expect(await f.login.session({ token })).toMatchObject({ needs_totp: true })
    f.people.set(ANA, { ...f.people.get(ANA)!, disabled_at: new Date(f.clock).toISOString() })
    await f.login.userChanged(ANA)
    expect(await f.login.session({ token })).toBeNull()
  })
})
