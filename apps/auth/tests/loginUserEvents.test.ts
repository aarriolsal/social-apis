// Against a real PostgreSQL, only with TEST_AUTH_DATABASE_URL (see loginFixture.ts).

import { expect, test } from 'bun:test'
import { sql } from 'drizzle-orm'
import { ADMIN, ANA, loginSuite } from './loginFixture'

loginSuite('loginUserEvents', (f) => {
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

  test('who has a password and a second factor, for anyone asked; nobody asked, nothing', async () => {
    await f.givePassword(ANA)
    expect(await f.login.usersStatus({ ids: [ANA, ADMIN] })).toEqual({
      [ANA]: { password: true, totp: false },
      [ADMIN]: { password: false, totp: false },
    })
    expect(await f.login.usersStatus({ ids: [] })).toEqual({})
  })

  test('a deleted user leaves nothing behind and their sessions end', async () => {
    await f.givePassword(ANA)
    const token = await f.sessionToken('ana')
    await f.login.userDeleted(ANA)
    expect(await f.login.session({ token })).toBeNull()
    expect(f.revoked).toContain(ANA)
    expect(await f.login.usersStatus({ ids: [ANA] })).toEqual({ [ANA]: { password: false, totp: false } })
  })

  test('cleaning drops what ended a week ago and keeps the rest', async () => {
    await f.givePassword(ANA)
    const token = await f.sessionToken('ana')
    await f.login.logout({ token: await f.sessionToken('ana') })
    const count = async () => (await f.db.execute<{ total: number }>(sql`SELECT count(*)::int AS total FROM sessions`))[0].total
    await f.login.clean()
    expect(await count()).toBe(2)
    f.clock += 8 * 24 * 3600_000
    await f.login.clean()
    // The one signed out a week ago is gone; the other one hasn't ended yet (only unused).
    expect(await count()).toBe(1)
    expect(token).toBeTruthy()
  })
})
