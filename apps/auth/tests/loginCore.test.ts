// Against a real PostgreSQL, only with TEST_AUTH_DATABASE_URL (see loginFixture.ts).

import { expect, test } from 'bun:test'
import { ADMIN, AGENT, ANA, IP, PASSWORD, loginSuite, refusal } from './loginFixture'
import { LIMITS } from '../src/login'

import { hotp, stepAt } from '../src/totp'

loginSuite('loginCore', (f) => {
  test('a recovery code works once, however it’s typed', async () => {
    await f.givePassword(ADMIN)
    const { recovery } = await f.setUpTotp(await f.sessionToken('admin'))
    const step = await f.signIn('admin')
    if (step.kind !== 'totp') throw new Error('Expected the second step')
    await f.login.loginTotp({ pending: step.pending, recovery: recovery[0].toUpperCase().replace('-', ''), ip: IP, agent: AGENT })
    const again = await f.signIn('admin')
    if (again.kind !== 'totp') throw new Error('Expected the second step')
    expect((await refusal(f.login.loginTotp({ pending: again.pending, recovery: recovery[0], ip: IP, agent: AGENT }))).code).toBe(
      'invalid_code',
    )
  })

  test('the same code at the same moment from two places: only one gets in', async () => {
    await f.givePassword(ADMIN)
    const { secret } = await f.setUpTotp(await f.sessionToken('admin'))
    f.clock += 30_000
    const a = await f.signIn('admin')
    const b = await f.signIn('admin')
    if (a.kind !== 'totp' || b.kind !== 'totp') throw new Error('Expected the second step')
    const code = hotp(secret, stepAt(f.clock))
    const results = await Promise.allSettled([
      f.login.loginTotp({ pending: a.pending, code, ip: IP, agent: AGENT }),
      f.login.loginTotp({ pending: b.pending, code, ip: IP, agent: AGENT }),
    ])
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
  })

  test('five failures for a username: a wait that grows; the address limit too', async () => {
    await f.givePassword(ANA)
    for (let i = 0; i < LIMITS.userFailures; i++) await refusal(f.signIn('ana', 'no es la contraseña'))
    const waited = await refusal(f.signIn('ana'))
    expect(waited).toEqual({ code: 'too_many_attempts', retryAfter: 30 })
    f.clock += 31_000
    await refusal(f.signIn('ana', 'no es la contraseña'))
    expect((await refusal(f.signIn('ana'))).retryAfter).toBe(60)
    f.clock += 61_000
    expect((await f.signIn('ana')).kind).toBe('session')

    // Another address, many usernames: 20 a minute.
    for (let i = 0; i < LIMITS.ipPerMinute; i++) await refusal(f.signIn(`nadie${i}`, PASSWORD, '198.51.100.7'))
    expect((await refusal(f.signIn('ana', PASSWORD, '198.51.100.7'))).code).toBe('too_many_attempts')
    expect((await f.signIn('ana', PASSWORD, '203.0.113.9')).kind).toBe('session')
  })
})
