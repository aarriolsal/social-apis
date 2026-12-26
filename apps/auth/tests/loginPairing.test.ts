// Against a real PostgreSQL, only with TEST_AUTH_DATABASE_URL (see loginFixture.ts).

import { expect, test } from 'bun:test'
import { ANA, IP, loginSuite, refusal } from './loginFixture'
import { LIMITS } from '../src/login'

loginSuite('loginPairing', (f) => {
  test('pairing the extension: a code once, for 10 minutes; its token only says whose it is', async () => {
    await f.givePassword(ANA)
    const token = await f.sessionToken('ana')
    const { code } = await f.login.pairCreate({ token })
    expect(code).toMatch(/^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/)
    const paired = await f.login.pairUse({ code: code.toLowerCase().replace('-', ''), ip: IP, agent: 'Firefox' })
    expect(paired.token).toMatch(/^ext_[A-Za-z0-9_-]{43}$/)
    expect(paired.user_id).toBe(ANA)
    expect((await refusal(f.login.pairUse({ code, ip: IP, agent: 'Firefox' }))).code).toBe('invalid_code')
    expect(await f.login.extension({ token: paired.token })).toMatchObject({ user_id: ANA })
    const list = await f.login.extensionsList({ token })
    expect(list).toHaveLength(1)
    expect(JSON.stringify(list)).not.toContain(paired.token)
    await f.login.extensionRevoke({ token, id: list[0].id })
    expect(await f.login.extension({ token: paired.token })).toBeNull()

    const late = await f.login.pairCreate({ token })
    f.clock += LIMITS.pairingMs + 1
    expect((await refusal(f.login.pairUse({ code: late.code, ip: IP, agent: '' }))).code).toBe('invalid_code')
    // Guessing: 20 a minute.
    for (let i = 0; i < LIMITS.ipPerMinute; i++) await refusal(f.login.pairUse({ code: 'AAAA-AAAA', ip: '198.51.100.9', agent: '' }))
    expect((await refusal(f.login.pairUse({ code: 'AAAA-AAAA', ip: '198.51.100.9', agent: '' }))).code).toBe('too_many_attempts')
    // Five failures in all make everyone wait (it's a code, not a person); later it works.
    f.clock += LIMITS.maxWaitMs + 1
    // Deleting the user takes their extensions too.
    const again = await f.login.pairUse({ code: (await f.login.pairCreate({ token })).code, ip: IP, agent: '' })
    await f.login.userDeleted(ANA)
    expect(await f.login.extension({ token: again.token })).toBeNull()
  })
})
