// Against a real PostgreSQL, only with TEST_AUTH_DATABASE_URL (see loginFixture.ts).

import { expect, test } from 'bun:test'
import { ADMIN, ANA, PASSWORD, loginSuite, refusal } from './loginFixture'
import { LIMITS } from '../src/login'

import { sql } from 'drizzle-orm'

loginSuite('loginResets', (f) => {
  test('nobody has a password at first; a reset link gives one, once', async () => {
    expect(await f.login.status()).toEqual({ setup_needed: true })
    const { token } = await f.login.resetCreate({ user_id: ADMIN, by: ADMIN })
    expect(await f.login.resetCheck({ token })).toEqual({ username: 'admin' })
    expect((await refusal(f.login.resetUse({ token, password: 'corta' }))).code).toBe('too_short')
    await f.login.resetUse({ token, password: PASSWORD })
    expect(await f.login.status()).toEqual({ setup_needed: false })
    expect(await f.login.resetCheck({ token })).toBeNull()
    expect((await refusal(f.login.resetUse({ token, password: PASSWORD }))).code).toBe('invalid_token')
  })

  test('a reset link expires in a day, and a newer one replaces it', async () => {
    const first = await f.login.resetCreate({ user_id: ANA, by: ADMIN })
    const second = await f.login.resetCreate({ user_id: ANA, by: ADMIN })
    expect(await f.login.resetCheck({ token: first.token })).toBeNull()
    f.clock += LIMITS.resetMs + 1
    expect(await f.login.resetCheck({ token: second.token })).toBeNull()
    // Only its hash is kept.
    const rows = await f.db.execute<{ token_hash: string }>(sql`SELECT token_hash FROM reset_tokens`)
    expect([...rows].some((row) => row.token_hash === second.token)).toBe(false)
  })
})
