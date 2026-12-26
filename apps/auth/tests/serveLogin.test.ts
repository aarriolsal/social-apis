// Against a real PostgreSQL, only with TEST_AUTH_DATABASE_URL (see loginFixture.ts).

import { expect, test } from 'bun:test'
import { AGENT, IP, loginSuite } from './loginFixture'

import { answerLogin } from '../src/serveLogin'

loginSuite('serveLogin', (f) => {
  test('over the bus: malformed requests and refusals are codes; nothing secret in an error', async () => {
    expect(await answerLogin(f.login, 'login', { v: 1, username: 'ana' })).toEqual({ ok: false, error: 'invalid_request' })
    expect(await answerLogin(f.login, 'login', { username: 'ana', password: 'x', ip: IP, agent: AGENT })).toEqual({
      ok: false,
      error: 'invalid_request',
    })
    expect(await answerLogin(f.login, 'login', { v: 1, username: 'ana', password: 'x', ip: IP, agent: AGENT })).toEqual({
      ok: false,
      error: 'invalid_credentials',
    })
    expect(await answerLogin(f.login, 'session', { v: 1, token: 'short' })).toEqual({ ok: false, error: 'invalid_request' })
    expect(await answerLogin(f.login, 'status', { v: 1 })).toEqual({ ok: true, result: { setup_needed: true } })
  })
})
