// The users service (apps/users) on the bus: who each user is and what each role allows.
// Requests (rpc.users.<action>) only from the gateway, which has already checked that whoever
// acts may (its access rules); the users service keeps the rules about the data itself (always
// an administrator, the default user, a role in use…). Every change is an event on
// evt.users.<what>.v1, kept by JetStream (stream EVENTS) so a service that was stopped catches
// up when it comes back. Version 1.

import { isDate, isObject, isText, type Json } from './validate'
import { isUserId } from './auth'

export const USERS_VERSION = 1

export type User = {
  id: string
  username: string
  name: string
  role: string
  is_default: boolean
  disabled_at: string | null
  created_at: string
  settings: Record<string, unknown>
}

export type RoleInfo = {
  id: string
  name: string
  description: string
  // What it allows (with what that implies); the administrator's is always every permission.
  permissions: string[]
  built_in: boolean
  // The administrator's can't change.
  locked: boolean
  created_at: string
  updated_at: string
}

// A user with their role's name and what it allows (nothing while disabled).
export type ResolvedUser = User & { role_name: string; permissions: string[] }

// Why a change was refused (the gateway turns each into its HTTP answer).
export const USER_ERRORS = ['username_taken', 'last_admin', 'default_user', 'role_not_found', 'not_found'] as const
export const ROLE_ERRORS = ['role_taken', 'locked_role', 'built_in_role', 'role_in_use', 'not_found'] as const
export type UserError = (typeof USER_ERRORS)[number]
export type RoleError = (typeof ROLE_ERRORS)[number]

// Letters, digits, dots, hyphens and underscores: what a login will accept.
export const USERNAME = /^[a-z0-9._-]{2,32}$/i
export const ROLE_ID = /^[a-z0-9][a-z0-9-]{1,31}$/
const PERMISSION = /^[a-z][a-z0-9.*_-]{0,63}$/

// What can be asked, each with its own subject (rpc.users.<action>).
export const USERS_ACTIONS = [
  'resolve',
  'lookup',
  'list',
  'get',
  'create',
  'update',
  'delete',
  'settings',
  'reset-settings',
  'roles',
  'role-create',
  'role-update',
  'role-delete',
] as const
export type UsersAction = (typeof USERS_ACTIONS)[number]

export type UserChange = { username?: string; name?: string; role?: string; disabled?: boolean }
export type RoleChange = { name?: string; description?: string; permissions?: string[] }

export type UsersRequests = {
  // Who a request is: a user by id, or the default user (null) while there's no login.
  resolve: { id: string | null }
  // A user by their username (the login: the auth service asks it).
  lookup: { username: string }
  list: Record<string, never>
  get: { id: string }
  create: { username: string; name: string; role?: string }
  update: { id: string; change: UserChange }
  delete: { id: string }
  settings: { id: string; change: Record<string, unknown> }
  'reset-settings': Record<string, never>
  roles: Record<string, never>
  'role-create': { id: string; name: string; description?: string; permissions: string[] }
  'role-update': { id: string; change: RoleChange }
  'role-delete': { id: string }
}

export type UsersReply<T> = { ok: true; result: T } | { ok: false; error: string }

const isName = (value: unknown) => isText(value, 80)
const isDescription = (value: unknown) => typeof value === 'string' && value.length <= 300
const isPermissionList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.length <= 200 && value.every((item) => typeof item === 'string' && PERMISSION.test(item))
const isUsername = (value: unknown): value is string => typeof value === 'string' && USERNAME.test(value)
const isRoleId = (value: unknown): value is string => typeof value === 'string' && ROLE_ID.test(value)
// Preferences: a small flat object of plain values (null removes one).
const SETTING_KEY = /^[a-zA-Z][a-zA-Z0-9_]{0,40}$/
const isSettings = (value: unknown): value is Record<string, unknown> =>
  isObject(value) &&
  Object.keys(value).length <= 50 &&
  Object.entries(value).every(
    ([key, item]) =>
      SETTING_KEY.test(key) &&
      (item === null || ['string', 'number', 'boolean'].includes(typeof item)) &&
      (typeof item !== 'string' || item.length <= 200),
  ) &&
  JSON.stringify(value).length <= 4000

const parseUserChange = (value: unknown): UserChange | null => {
  if (!isObject(value)) return null
  const change: UserChange = {}
  if (value.username !== undefined) {
    if (!isUsername(value.username)) return null
    change.username = value.username
  }
  if (value.name !== undefined) {
    if (!isName(value.name)) return null
    change.name = value.name as string
  }
  if (value.role !== undefined) {
    if (!isRoleId(value.role)) return null
    change.role = value.role
  }
  if (value.disabled !== undefined) {
    if (typeof value.disabled !== 'boolean') return null
    change.disabled = value.disabled
  }
  return change
}

const parseRoleChange = (value: unknown): RoleChange | null => {
  if (!isObject(value)) return null
  const change: RoleChange = {}
  if (value.name !== undefined) {
    if (!isName(value.name)) return null
    change.name = value.name as string
  }
  if (value.description !== undefined) {
    if (!isDescription(value.description)) return null
    change.description = value.description as string
  }
  if (value.permissions !== undefined) {
    if (!isPermissionList(value.permissions)) return null
    change.permissions = value.permissions
  }
  return change
}

const nothing = (value: Json) => (Object.keys(value).length === 0 ? {} : null)

// Each request read field by field (anything off: null, and the users service refuses it).
const parsers: { [A in UsersAction]: (value: Json) => UsersRequests[A] | null } = {
  resolve: (value) => (value.id === null ? { id: null } : isUserId(value.id) ? { id: value.id } : null),
  lookup: (value) => (typeof value.username === 'string' && value.username.length <= 64 ? { username: value.username } : null),
  list: (value) => nothing(value) as Record<string, never> | null,
  get: (value) => (isUserId(value.id) ? { id: value.id } : null),
  create: (value) =>
    isUsername(value.username) && isName(value.name) && (value.role === undefined || isRoleId(value.role))
      ? { username: value.username, name: value.name as string, ...(value.role === undefined ? {} : { role: value.role as string }) }
      : null,
  update: (value) => {
    const change = parseUserChange(value.change)
    return isUserId(value.id) && change ? { id: value.id, change } : null
  },
  delete: (value) => (isUserId(value.id) ? { id: value.id } : null),
  settings: (value) => (isUserId(value.id) && isSettings(value.change) ? { id: value.id, change: value.change } : null),
  'reset-settings': (value) => nothing(value) as Record<string, never> | null,
  roles: (value) => nothing(value) as Record<string, never> | null,
  'role-create': (value) =>
    isRoleId(value.id) &&
    isName(value.name) &&
    (value.description === undefined || isDescription(value.description)) &&
    isPermissionList(value.permissions)
      ? {
          id: value.id,
          name: value.name as string,
          ...(value.description === undefined ? {} : { description: value.description as string }),
          permissions: value.permissions,
        }
      : null,
  'role-update': (value) => {
    const change = parseRoleChange(value.change)
    return isRoleId(value.id) && change ? { id: value.id, change } : null
  },
  'role-delete': (value) => (isRoleId(value.id) ? { id: value.id } : null),
}

export const parseUsersRequest = <A extends UsersAction>(action: A, value: unknown): UsersRequests[A] | null => {
  if (!isObject(value) || value.v !== USERS_VERSION) return null
  const { v: _version, ...rest } = value
  return parsers[action](rest)
}

export const isUser = (value: unknown): value is User =>
  isObject(value) &&
  isUserId(value.id) &&
  isUsername(value.username) &&
  isName(value.name) &&
  isRoleId(value.role) &&
  typeof value.is_default === 'boolean' &&
  (value.disabled_at === null || isDate(value.disabled_at)) &&
  isDate(value.created_at) &&
  isObject(value.settings)

export const isResolvedUser = (value: unknown): value is ResolvedUser =>
  isUser(value) && isText((value as Json).role_name, 80) && isPermissionList((value as Json).permissions)

export const isRoleInfo = (value: unknown): value is RoleInfo =>
  isObject(value) &&
  isRoleId(value.id) &&
  isName(value.name) &&
  isDescription(value.description) &&
  isPermissionList(value.permissions) &&
  typeof value.built_in === 'boolean' &&
  typeof value.locked === 'boolean' &&
  isDate(value.created_at) &&
  isDate(value.updated_at)

export const parseUsersReply = (value: unknown): UsersReply<unknown> | null => {
  if (!isObject(value)) return null
  if (value.ok === true && 'result' in value) return { ok: true, result: value.result }
  if (value.ok === false && isText(value.error, 300)) return { ok: false, error: value.error }
  return null
}

// ---------------------------------------------------------------- events

export const EVENTS_STREAM = 'EVENTS'
// How long events are kept: a service stopped for less than this catches up when it's back.
export const EVENTS_KEPT_DAYS = 7
// The stream, the same for whoever makes sure it exists. Duplicates (the same event sent
// again after a failure, by its id) are dropped within the window.
export const EVENTS_STREAM_CONFIG = {
  name: EVENTS_STREAM,
  subjects: ['evt.>'],
  max_age_ms: EVENTS_KEPT_DAYS * 24 * 60 * 60 * 1000,
  duplicate_window_ms: 10 * 60 * 1000,
  max_bytes: 256 * 1024 * 1024,
} as const

export const USER_EVENTS = ['user-created', 'user-updated', 'user-deleted', 'role-changed'] as const
export type UserEventKind = (typeof USER_EVENTS)[number]
// `id`: the user's (or, for role-changed, the role's).
export type UserEvent = { v: typeof USERS_VERSION; kind: UserEventKind; id: string; at: string }

export const userEvent = (kind: UserEventKind, id: string, at = new Date()): UserEvent => ({
  v: USERS_VERSION,
  kind,
  id,
  at: at.toISOString(),
})

export const parseUserEvent = (value: unknown): UserEvent | null => {
  if (!isObject(value) || value.v !== USERS_VERSION || !USER_EVENTS.includes(value.kind as UserEventKind) || !isDate(value.at)) return null
  const kind = value.kind as UserEventKind
  const goodId = kind === 'role-changed' ? isRoleId(value.id) : isUserId(value.id)
  return goodId ? { v: USERS_VERSION, kind, id: value.id as string, at: value.at as string } : null
}
