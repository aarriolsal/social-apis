import { describe, expect, test } from 'bun:test'
import { busAccess } from '../src/access'
import { isLoginResultOf, isNewSession, parseLoginReply, parseLoginRequest } from '../src/login'
import { subjects } from '../src/subjects'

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

  test('sessions, confirming, the second factor off and the extension: only what each needs', () => {
    expect(parseLoginRequest('sessions-revoke', { v: 1, token: TOKEN, id: ID })).toEqual({ token: TOKEN, id: ID })
    expect(parseLoginRequest('sessions-revoke', { v: 1, token: TOKEN, others: true })).toEqual({ token: TOKEN, others: true })
    // One or the other, never both or neither.
    expect(parseLoginRequest('sessions-revoke', { v: 1, token: TOKEN, id: ID, others: true })).toBeNull()
    expect(parseLoginRequest('sessions-revoke', { v: 1, token: TOKEN })).toBeNull()
    expect(parseLoginRequest('sessions-revoke', { v: 1, token: TOKEN, others: 'yes' })).toBeNull()
    expect(parseLoginRequest('confirm', { v: 1, token: TOKEN, password: 'x' })).toEqual({ token: TOKEN, password: 'x' })
    expect(parseLoginRequest('confirm', { v: 1, token: TOKEN, password: 'x', code: '123456' })).toMatchObject({ code: '123456' })
    expect(parseLoginRequest('confirm', { v: 1, token: TOKEN, password: 'x', code: 'abc' })).toBeNull()
    expect(parseLoginRequest('totp-disable', { v: 1, token: TOKEN, password: 'x' })).toBeNull()
    const pairing = { v: 1, ip: '', agent: '' }
    expect(parseLoginRequest('pair-use', { ...pairing, code: 'ABCD-EFGH' })).toMatchObject({ code: 'ABCD-EFGH' })
    expect(parseLoginRequest('pair-use', { ...pairing, code: 'abcdefgh' })).toMatchObject({ code: 'abcdefgh' })
    // Letters and digits that look alike (0, O, 1, I, L) are never in a code.
    expect(parseLoginRequest('pair-use', { ...pairing, code: 'ABCD-EFG0' })).toBeNull()
    expect(parseLoginRequest('pair-use', { ...pairing, code: 'ABCD-EFGHI' })).toBeNull()
    expect(parseLoginRequest('extension', { v: 1, token: `ext_${TOKEN}` })).toEqual({ token: `ext_${TOKEN}` })
    // A browser session's token is not an extension's, nor the other way round.
    expect(parseLoginRequest('extension', { v: 1, token: TOKEN })).toBeNull()
    expect(parseLoginRequest('session', { v: 1, token: `ext_${TOKEN}` })).toBeNull()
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

describe('what each action answers', () => {
  const TOKEN = 'a'.repeat(43)
  const USER = '00000000-0000-4000-8000-000000000002'
  const NOW = '2026-12-26T10:00:00.000Z'

  test('a yes, a list, an object or nothing, as that action gives it', () => {
    expect(isLoginResultOf('logout', true)).toBe(true)
    expect(isLoginResultOf('logout', false)).toBe(false)
    expect(isLoginResultOf('status', { setup_needed: false })).toBe(true)
    expect(isLoginResultOf('status', {})).toBe(false)
    expect(isLoginResultOf('session', null)).toBe(true)
    expect(isLoginResultOf('reset-check', { username: 'ana' })).toBe(true)
    expect(isLoginResultOf('reset-check', { username: '' })).toBe(false)
    expect(isLoginResultOf('reset-create', { token: TOKEN, expires_at: NOW })).toBe(true)
    expect(isLoginResultOf('pair-create', { code: 'ABCD-EFGH', expires_at: NOW })).toBe(true)
    expect(isLoginResultOf('pair-create', { code: 'nope', expires_at: NOW })).toBe(false)
  })

  test('lists are checked item by item; the secrets of the second factor have their shapes', () => {
    const session = {
      id: '1',
      amr: ['pwd'],
      ip: '192.0.2.1',
      agent: 'test',
      created_at: NOW,
      last_used_at: NOW,
      expires_at: NOW,
      current: true,
    }
    expect(isLoginResultOf('sessions-list', [session])).toBe(true)
    expect(isLoginResultOf('sessions-list', [session, { ...session, amr: ['magic'] }])).toBe(false)
    expect(isLoginResultOf('sessions-list', 'all')).toBe(false)
    expect(isLoginResultOf('users-status', { [USER]: { password: true, totp: false } })).toBe(true)
    expect(isLoginResultOf('users-status', { someone: { password: true, totp: false } })).toBe(false)
    expect(isLoginResultOf('totp-begin', { uri: 'otpauth://totp/x', secret: 'ABC' })).toBe(true)
    expect(isLoginResultOf('totp-confirm', { recovery_codes: ['abcde-fghij'] })).toBe(true)
    expect(isLoginResultOf('totp-confirm', { recovery_codes: ['x'] })).toBe(false)
    expect(isLoginResultOf('pair-use', { token: `ext_${TOKEN}`, user_id: USER, username: 'ana' })).toBe(true)
    expect(isLoginResultOf('extension', { id: '1', user_id: USER })).toBe(true)
  })
})
