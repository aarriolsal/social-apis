import { expect, test } from 'bun:test'
import { isUsersRefusalOf, isUsersResultOf, parseUserEvent, parseUsersReply } from '../src/users'

const USER = {
  id: '00000000-0000-4000-8000-000000000002',
  username: 'ana',
  name: 'Ana',
  role: 'user',
  is_default: false,
  disabled_at: null,
  created_at: '2026-12-26T10:00:00.000Z',
  settings: {},
}
const ROLE = {
  id: 'user',
  name: 'Usuario',
  description: '',
  permissions: ['network.*'],
  built_in: true,
  locked: false,
  created_at: '2026-12-26T10:00:00.000Z',
  updated_at: '2026-12-26T10:00:00.000Z',
}

test('what each action answers: a user, nobody, a list, a role with its users, a yes', () => {
  expect(isUsersResultOf('get', USER)).toBe(true)
  expect(isUsersResultOf('get', null)).toBe(true)
  expect(isUsersResultOf('create', null)).toBe(false)
  expect(isUsersResultOf('list', [USER, { ...USER, id: 'nope' }])).toBe(false)
  expect(isUsersResultOf('resolve', { ...USER, role_name: 'Usuario', permissions: ['network.*'] })).toBe(true)
  expect(isUsersResultOf('resolve', USER)).toBe(false)
  expect(isUsersResultOf('roles', [{ ...ROLE, users: 2 }])).toBe(true)
  expect(isUsersResultOf('roles', [ROLE])).toBe(false)
  expect(isUsersResultOf('delete', true)).toBe(true)
  expect(isUsersResultOf('delete', false)).toBe(false)
})

test('a refusal counts only from the actions whose rules give it', () => {
  expect(isUsersRefusalOf('delete', 'last_admin')).toBe(true)
  expect(isUsersRefusalOf('role-delete', 'role_in_use')).toBe(true)
  expect(isUsersRefusalOf('role-delete', 'last_admin')).toBe(false)
  expect(isUsersRefusalOf('get', 'not_found')).toBe(false)
  expect(isUsersRefusalOf('create', 'unavailable')).toBe(false)
})

test('a reply and an event, read field by field', () => {
  expect(parseUsersReply({ ok: true, result: 1 })).toEqual({ ok: true, result: 1 })
  expect(parseUsersReply({ ok: false, error: 'last_admin' })).toEqual({ ok: false, error: 'last_admin' })
  expect(parseUsersReply({ ok: 'yes' })).toBeNull()
  const at = '2026-12-26T10:00:00.000Z'
  expect(parseUserEvent({ v: 1, kind: 'user-deleted', id: USER.id, at })).toEqual({ v: 1, kind: 'user-deleted', id: USER.id, at })
  expect(parseUserEvent({ v: 1, kind: 'role-changed', id: 'user', at })?.kind).toBe('role-changed')
  expect(parseUserEvent({ v: 1, kind: 'user-deleted', id: 'user', at })).toBeNull()
  expect(parseUserEvent({ v: 1, kind: 'party', id: USER.id, at })).toBeNull()
})
