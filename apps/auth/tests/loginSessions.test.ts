// Against a real PostgreSQL, only with TEST_AUTH_DATABASE_URL (see loginFixture.ts).

import { expect, test } from 'bun:test'
import { ADMIN, ANA, loginSuite, refusal } from './loginFixture'

loginSuite('loginSessions', (f) => {
  test('your sessions: listed without tokens, one ended, or all the others; never someone else’s', async () => {
    await f.givePassword(ANA)
    await f.givePassword(ADMIN)
    const mine = await f.sessionToken('ana')
    const other = await f.sessionToken('ana')
    const list = await f.login.sessionsList({ token: mine })
    expect(list).toHaveLength(2)
    expect(list.filter((each) => each.current)).toHaveLength(1)
    expect(JSON.stringify(list)).not.toContain(mine)
    const otherId = list.find((each) => !each.current)!.id
    // Not from someone else's session.
    const adminFirst = await f.signIn('admin')
    if (adminFirst.kind !== 'session') throw new Error('Expected a session')
    expect((await refusal(f.login.sessionsRevoke({ token: adminFirst.session.token, id: otherId }))).code).toBe('not_found')
    await f.login.sessionsRevoke({ token: mine, id: otherId })
    expect(await f.login.session({ token: other })).toBeNull()
    const third = await f.sessionToken('ana')
    await f.login.sessionsRevoke({ token: mine, others: true })
    expect(await f.login.session({ token: third })).toBeNull()
    expect(await f.login.session({ token: mine })).not.toBeNull()
    await f.login.sessionsRevokeUser({ user_id: ANA })
    expect(await f.login.session({ token: mine })).toBeNull()
  })
})
