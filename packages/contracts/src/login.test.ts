import { describe, expect, test } from 'bun:test'
import { busAccess } from './access'
import { isNewSession, parseLoginReply, parseLoginRequest } from './login'
import { subjects } from './subjects'

const TOKEN = 'a'.repeat(43)
const ID = '00000000-0000-4000-8000-000000000001'

describe('login requests', () => {
  test('need the version and every field, of the right kind', () => {
    expect(parseLoginRequest('login', { v: 1, username: 'ana', password: 'x', ip: '', agent: '' })).toEqual({
      username: 'ana',
      password: 'x',
      ip: '',
      agent: '',
    })
    expect(parseLoginRequest('login', { username: 'ana', password: 'x', ip: '', agent: '' })).toBeNull()
    expect(parseLoginRequest('login', { v: 2, username: 'ana', password: 'x', ip: '', agent: '' })).toBeNull()
    expect(parseLoginRequest('login', { v: 1, username: 'ana', password: '', ip: '', agent: '' })).toBeNull()
    expect(parseLoginRequest('login', { v: 1, username: 'ana', password: 'x'.repeat(1025), ip: '', agent: '' })).toBeNull()
    expect(parseLoginRequest('session', { v: 1, token: 'short' })).toBeNull()
    expect(parseLoginRequest('session', { v: 1, token: TOKEN })).toEqual({ token: TOKEN })
    expect(parseLoginRequest('reset-create', { v: 1, user_id: 'nope', by: ID })).toBeNull()
    expect(parseLoginRequest('users-status', { v: 1, ids: [ID, 'nope'] })).toBeNull()
  })

  test('the second step: a code or a recovery code, exactly one', () => {
    const base = { v: 1, pending: TOKEN, ip: '', agent: '' }
    expect(parseLoginRequest('login-totp', { ...base, code: '123456' })).toMatchObject({ code: '123456' })
    expect(parseLoginRequest('login-totp', { ...base, recovery: 'abcde-fghij' })).toMatchObject({ recovery: 'abcde-fghij' })
    expect(parseLoginRequest('login-totp', base)).toBeNull()
    expect(parseLoginRequest('login-totp', { ...base, code: '123456', recovery: 'abcde-fghij' })).toBeNull()
    expect(parseLoginRequest('login-totp', { ...base, code: '12a456' })).toBeNull()
  })

  test('replies: a known refusal, or a result', () => {
    expect(parseLoginReply({ ok: false, error: 'too_many_attempts', retry_after: 30 })).toEqual({
      ok: false,
      error: 'too_many_attempts',
      retry_after: 30,
    })
    expect(parseLoginReply({ ok: false, error: 'whatever' })).toBeNull()
    expect(parseLoginReply({ ok: true, result: null })).toEqual({ ok: true, result: null })
    expect(isNewSession({ token: TOKEN, user_id: ID, expires_at: new Date().toISOString(), needs_totp: false })).toBe(true)
    expect(isNewSession({ token: TOKEN, expires_at: new Date().toISOString(), needs_totp: false })).toBe(false)
  })

  test('only the gateway may ask; only the auth service answers', () => {
    expect(busAccess('gateway').publish).toContain(subjects.loginRequests)
    expect(busAccess('auth').subscribe).toContain(subjects.loginRequests)
    for (const service of ['x', 'users', 'watchdog', 'backup']) {
      expect(busAccess(service).publish).not.toContain(subjects.loginRequests)
      expect(busAccess(service).subscribe).not.toContain(subjects.loginRequests)
    }
    // The gateway hears when sessions end; the auth service may only look users up.
    expect(busAccess('gateway').subscribe).toContain(subjects.sessionsRevoked)
    expect(busAccess('auth').publish).toEqual(expect.arrayContaining(['rpc.users.lookup', 'rpc.users.resolve']))
    expect(busAccess('auth').publish).not.toContain(subjects.usersRequests)
  })
})
