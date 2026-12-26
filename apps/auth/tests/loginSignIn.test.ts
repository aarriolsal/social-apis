// Against a real PostgreSQL, only with TEST_AUTH_DATABASE_URL (see loginFixture.ts).

import { expect, test } from 'bun:test'
import { ADMIN, AGENT, ANA, IP, loginSuite, refusal } from './loginFixture'
import { LIMITS } from '../src/loginCore'
import { hotp, stepAt } from '../src/totp'

loginSuite('loginSignIn', (f) => {
  test('the same answer for a wrong password and for nobody, and a disabled user can’t', async () => {
    await f.givePassword(ANA)
    expect((await refusal(f.signIn('ana', 'otra contraseña larga'))).code).toBe('invalid_credentials')
    expect((await refusal(f.signIn('nadie'))).code).toBe('invalid_credentials')
    f.people.set(ANA, { ...f.people.get(ANA)!, disabled_at: new Date(f.clock).toISOString() })
    expect((await refusal(f.signIn('ana'))).code).toBe('invalid_credentials')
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
})
