// Against a real PostgreSQL, only with TEST_AUTH_DATABASE_URL (see loginFixture.ts).

import { expect, test } from 'bun:test'
import { ADMIN, ANA, PASSWORD, loginSuite, refusal } from './loginFixture'
import { LIMITS } from '../src/login'

import { hotp, stepAt } from '../src/totp'
import { sql } from 'drizzle-orm'

loginSuite('loginSecondFactor', (f) => {
  test('an administrator removes someone’s second factor; deleting a user leaves nothing', async () => {
    await f.givePassword(ADMIN)
    const token = await f.sessionToken('admin')
    await f.setUpTotp(token)
    expect((await f.login.usersStatus({ ids: [ADMIN, ANA] }))[ADMIN]).toEqual({ password: true, totp: true })
    await f.login.totpRemove({ user_id: ADMIN })
    expect(await f.login.session({ token })).toBeNull()
    const again = await f.signIn('admin')
    expect(again.kind === 'session' && again.session.needs_totp).toBe(true)

    await f.login.userDeleted(ADMIN)
    for (const table of ['credentials', 'totp', 'recovery_codes', 'sessions', 'reset_tokens'])
      expect([...(await f.db.execute(sql.raw(`SELECT 1 FROM ${table}`)))]).toHaveLength(0)
  })

  test('the TOTP secret is encrypted for its user', async () => {
    await f.givePassword(ANA)
    const token = await f.sessionToken('ana')
    const { uri } = await f.login.totpBegin({ token })
    const plain = new URL(uri).searchParams.get('secret')
    const [row] = await f.db.execute<{ secret: string }>(sql`SELECT secret FROM totp`)
    expect(row.secret).not.toContain(plain)
    expect((await refusal(f.login.totpConfirm({ token, code: '123456' }))).code).toBe('invalid_code')
  })

  test('proving who one is again: the password, and the code if they have a second factor', async () => {
    await f.givePassword(ANA)
    const token = await f.sessionToken('ana')
    expect((await f.login.session({ token }))?.reauth_at).toBeNull()
    expect((await refusal(f.login.confirm({ token, password: 'no es esta' }))).code).toBe('invalid_credentials')
    await f.login.confirm({ token, password: PASSWORD })
    expect((await f.login.session({ token }))?.reauth_at).toBe(new Date(f.clock).toISOString())

    const { secret } = await f.setUpTotp(token)
    f.clock += 30_000
    expect((await refusal(f.login.confirm({ token, password: PASSWORD }))).code).toBe('invalid_code')
    await f.login.confirm({ token, password: PASSWORD, code: hotp(secret, stepAt(f.clock)) })
    // Guessing through it counts as failed sign-ins.
    for (let i = 0; i < LIMITS.userFailures; i++) await refusal(f.login.confirm({ token, password: `mal ${i}` }))
    expect((await refusal(f.login.confirm({ token, password: PASSWORD }))).code).toBe('too_many_attempts')
  })

  test('one’s own second factor off: password and code; never for an administrator', async () => {
    await f.givePassword(ANA)
    const token = await f.sessionToken('ana')
    expect((await refusal(f.login.totpDisable({ token, password: PASSWORD, code: '123456' }))).code).toBe('totp_missing')
    const { secret } = await f.setUpTotp(token)
    f.clock += 30_000
    expect((await refusal(f.login.totpDisable({ token, password: PASSWORD, code: '000000' }))).code).toBe('invalid_code')
    f.clock += 30_000
    await f.login.totpDisable({ token, password: PASSWORD, code: hotp(secret, stepAt(f.clock)) })
    expect((await f.login.usersStatus({ ids: [ANA] }))[ANA].totp).toBe(false)
    expect((await f.signIn('ana')).kind).toBe('session')

    await f.givePassword(ADMIN)
    const adminToken = await f.sessionToken('admin')
    const admin = await f.setUpTotp(adminToken)
    f.clock += 30_000
    expect(
      (await refusal(f.login.totpDisable({ token: adminToken, password: PASSWORD, code: hotp(admin.secret, stepAt(f.clock)) }))).code,
    ).toBe('totp_required')
  })
})
