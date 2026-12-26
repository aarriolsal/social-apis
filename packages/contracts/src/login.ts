// The login, between the gateway and the auth service (rpc.auth.user.<action>, only the
// gateway may ask): passwords, sessions, the second factor (TOTP) and reset links (the first
// administrator's password too: apps/auth/src/reset.ts, on the server), one's sessions, proving
// who one is again before something dangerous, and the browser extension's pairing. The browser
// only ever has an opaque session token in an HttpOnly cookie; the auth service keeps its
// SHA-256. Version 1.

import { isOneOf } from '@social-apis/core'
import { isCount, isDate, isObject, isText, type Json } from './validate'
import { isUserId } from './auth'

export const LOGIN_VERSION = 1

export const LOGIN_ACTIONS = [
  'status',
  'login',
  'login-totp',
  'session',
  'logout',
  'password',
  'totp-begin',
  'totp-confirm',
  'totp-remove',
  'reset-create',
  'reset-check',
  'reset-use',
  'users-status',
  'totp-disable',
  'confirm',
  'sessions-list',
  'sessions-revoke',
  'sessions-revoke-user',
  'pair-create',
  'pair-use',
  'extension',
  'extensions-list',
  'extension-revoke',
] as const
export type LoginAction = (typeof LOGIN_ACTIONS)[number]

// Why something was refused (the gateway answers each with its HTTP status and the web says it
// in the user's language). The same `invalid_credentials` whether the user exists or not.
export const LOGIN_ERRORS = [
  'invalid_request',
  'invalid_credentials',
  'too_many_attempts',
  'invalid_code',
  'expired',
  'invalid_token',
  'totp_exists',
  'totp_missing',
  'too_short',
  'too_long',
  'too_common',
  'like_username',
  'not_found',
  'totp_required',
  'unavailable',
] as const
export type LoginError = (typeof LOGIN_ERRORS)[number]

// What the browser's session is: who, how they proved it (`pwd`, `otp`), and whether they must
// set up their second factor before anything else (an administrator without one).
export type SessionInfo = {
  id: string
  user_id: string
  amr: string[]
  needs_totp: boolean
  created_at: string
  expires_at: string
  // When they last proved who they are again (null: not since signing in).
  reauth_at: string | null
}
// One of a user's sessions, as «your sessions» lists them (never its token).
export type SessionSummary = {
  id: string
  amr: string[]
  ip: string
  agent: string
  created_at: string
  last_used_at: string
  expires_at: string
  current: boolean
}
// A paired extension, as the profile lists them.
export type ExtensionSummary = { id: string; agent: string; created_at: string; last_used_at: string }
// A new session: its token goes in the cookie, once.
export type NewSession = { token: string; user_id: string; expires_at: string; needs_totp: boolean }
export type LoginResult = { kind: 'session'; session: NewSession } | { kind: 'totp'; pending: string }
// Whether nobody has a password yet (the sign-in page says how to make the first one).
export type AuthStatus = { setup_needed: boolean }
export type CredentialStatus = { password: boolean; totp: boolean }

const TOKEN = /^[A-Za-z0-9_-]{43}$/
const isToken = (value: unknown): value is string => typeof value === 'string' && TOKEN.test(value)
const isPassword = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 1024
const isUsernameText = (value: unknown): value is string => isText(value, 64)
// What the profile shows to pair the extension: eight letters and digits (no 0/O, 1/I/L), with
// or without the hyphen in the middle.
export const PAIRING_CODE = /^[A-HJKMNP-Z2-9]{4}-?[A-HJKMNP-Z2-9]{4}$/i
const isPairingCode = (value: unknown): value is string => typeof value === 'string' && PAIRING_CODE.test(value)
// An extension's token: told apart from a session's by its prefix.
export const EXTENSION_TOKEN = /^ext_[A-Za-z0-9_-]{43}$/
const isExtensionToken = (value: unknown): value is string => typeof value === 'string' && EXTENSION_TOKEN.test(value)
const isCode = (value: unknown): value is string => typeof value === 'string' && /^[0-9 ]{6,8}$/.test(value)
const isRecovery = (value: unknown): value is string => typeof value === 'string' && /^[a-z0-9-]{10,24}$/i.test(value)
// Where the request came from, only to limit attempts and list sessions (never to decide).
const isIp = (value: unknown): value is string => typeof value === 'string' && value.length <= 64
const isAgent = (value: unknown): value is string => typeof value === 'string' && value.length <= 300

export type LoginRequests = {
  status: Record<string, never>
  login: { username: string; password: string; ip: string; agent: string }
  'login-totp': { pending: string; code?: string; recovery?: string; ip: string; agent: string }
  session: { token: string }
  logout: { token: string }
  password: { token: string; current: string; next: string }
  'totp-begin': { token: string }
  'totp-confirm': { token: string; code: string }
  'totp-remove': { user_id: string }
  'reset-create': { user_id: string; by: string }
  'reset-check': { token: string }
  'reset-use': { token: string; password: string }
  'users-status': { ids: string[] }
  // One's own second factor off, knowing the password and a code (not for administrators).
  'totp-disable': { token: string; password: string; code: string }
  // Proving who one is again (the password, and a code if they have a second factor).
  confirm: { token: string; password: string; code?: string }
  'sessions-list': { token: string }
  // One of one's sessions (`id`), or all the others (`others`).
  'sessions-revoke': { token: string; id?: string; others?: true }
  // Every session of someone (an administrator does it).
  'sessions-revoke-user': { user_id: string }
  'pair-create': { token: string }
  'pair-use': { code: string; ip: string; agent: string }
  // Whose an extension's token is (null: none, or revoked).
  extension: { token: string }
  'extensions-list': { token: string }
  'extension-revoke': { token: string; id: string }
}

const parsers: { [A in LoginAction]: (value: Json) => LoginRequests[A] | null } = {
  status: (value) => (Object.keys(value).length === 0 ? {} : null),
  login: (value) =>
    isUsernameText(value.username) && isPassword(value.password) && isIp(value.ip) && isAgent(value.agent)
      ? { username: value.username, password: value.password, ip: value.ip, agent: value.agent }
      : null,
  'login-totp': (value) => {
    // Exactly one: a code from the app, or one of the recovery codes.
    const code = value.code === undefined ? undefined : isCode(value.code) ? value.code : null
    const recovery = value.recovery === undefined ? undefined : isRecovery(value.recovery) ? value.recovery : null
    if (code === null || recovery === null || (code === undefined) === (recovery === undefined)) return null
    if (!isToken(value.pending) || !isIp(value.ip) || !isAgent(value.agent)) return null
    return { pending: value.pending, ...(code ? { code } : {}), ...(recovery ? { recovery } : {}), ip: value.ip, agent: value.agent }
  },
  session: (value) => (isToken(value.token) ? { token: value.token } : null),
  logout: (value) => (isToken(value.token) ? { token: value.token } : null),
  password: (value) =>
    isToken(value.token) && isPassword(value.current) && isPassword(value.next)
      ? { token: value.token, current: value.current, next: value.next }
      : null,
  'totp-begin': (value) => (isToken(value.token) ? { token: value.token } : null),
  'totp-confirm': (value) => (isToken(value.token) && isCode(value.code) ? { token: value.token, code: value.code } : null),
  'totp-remove': (value) => (isUserId(value.user_id) ? { user_id: value.user_id } : null),
  'reset-create': (value) => (isUserId(value.user_id) && isUserId(value.by) ? { user_id: value.user_id, by: value.by } : null),
  'reset-check': (value) => (isToken(value.token) ? { token: value.token } : null),
  'reset-use': (value) => (isToken(value.token) && isPassword(value.password) ? { token: value.token, password: value.password } : null),
  'users-status': (value) =>
    Array.isArray(value.ids) && value.ids.length <= 1000 && value.ids.every(isUserId) ? { ids: value.ids } : null,
  'totp-disable': (value) =>
    isToken(value.token) && isPassword(value.password) && isCode(value.code)
      ? { token: value.token, password: value.password, code: value.code }
      : null,
  confirm: (value) =>
    isToken(value.token) && isPassword(value.password) && (value.code === undefined || isCode(value.code))
      ? { token: value.token, password: value.password, ...(value.code === undefined ? {} : { code: value.code }) }
      : null,
  'sessions-list': (value) => (isToken(value.token) ? { token: value.token } : null),
  'sessions-revoke': (value) => {
    if (!isToken(value.token)) return null
    if (value.others === true && value.id === undefined) return { token: value.token, others: true }
    return isUserId(value.id) && value.others === undefined ? { token: value.token, id: value.id } : null
  },
  'sessions-revoke-user': (value) => (isUserId(value.user_id) ? { user_id: value.user_id } : null),
  'pair-create': (value) => (isToken(value.token) ? { token: value.token } : null),
  'pair-use': (value) =>
    isPairingCode(value.code) && isIp(value.ip) && isAgent(value.agent) ? { code: value.code, ip: value.ip, agent: value.agent } : null,
  extension: (value) => (isExtensionToken(value.token) ? { token: value.token } : null),
  'extensions-list': (value) => (isToken(value.token) ? { token: value.token } : null),
  'extension-revoke': (value) => (isToken(value.token) && isUserId(value.id) ? { token: value.token, id: value.id } : null),
}

export const parseLoginRequest = <A extends LoginAction>(action: A, value: unknown): LoginRequests[A] | null => {
  if (!isObject(value) || value.v !== LOGIN_VERSION) return null
  const { v: _version, ...rest } = value
  return parsers[action](rest)
}

export type LoginReply<T> = { ok: true; result: T } | { ok: false; error: LoginError; retry_after?: number }

export const parseLoginReply = (value: unknown): LoginReply<unknown> | null => {
  if (!isObject(value)) return null
  if (value.ok === true && 'result' in value) return { ok: true, result: value.result }
  if (value.ok === false && isOneOf(LOGIN_ERRORS, value.error))
    return {
      ok: false,
      error: value.error,
      ...(isCount(value.retry_after) ? { retry_after: value.retry_after } : {}),
    }
  return null
}

const isAmr = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => item === 'pwd' || item === 'otp')

export const isSessionInfo = (value: unknown): value is SessionInfo =>
  isObject(value) &&
  isText(value.id, 64) &&
  isUserId(value.user_id) &&
  isAmr(value.amr) &&
  typeof value.needs_totp === 'boolean' &&
  isDate(value.created_at) &&
  isDate(value.expires_at) &&
  (value.reauth_at === null || isDate(value.reauth_at))

export const isNewSession = (value: unknown): value is NewSession =>
  isObject(value) && isToken(value.token) && isUserId(value.user_id) && isDate(value.expires_at) && typeof value.needs_totp === 'boolean'

export const isLoginResult = (value: unknown): value is LoginResult =>
  isObject(value) && ((value.kind === 'session' && isNewSession(value.session)) || (value.kind === 'totp' && isToken(value.pending)))

// What each action answers: the auth service's results, as the gateway reads them.
export type TotpSetup = { uri: string; secret: string }
export type ResetLink = { token: string; expires_at: string }
export type Pairing = { code: string; expires_at: string }
export type PairedExtension = { token: string; user_id: string; username: string }
export type ExtensionOwner = { id: string; user_id: string }

export type LoginResults = {
  status: AuthStatus
  login: LoginResult
  'login-totp': NewSession
  session: SessionInfo | null
  logout: boolean
  password: boolean
  'totp-begin': TotpSetup
  'totp-confirm': { recovery_codes: string[] }
  'totp-remove': boolean
  'reset-create': ResetLink
  'reset-check': { username: string } | null
  'reset-use': boolean
  'users-status': Record<string, CredentialStatus>
  'totp-disable': boolean
  confirm: boolean
  'sessions-list': SessionSummary[]
  'sessions-revoke': boolean
  'sessions-revoke-user': boolean
  'pair-create': Pairing
  'pair-use': PairedExtension
  extension: ExtensionOwner | null
  'extensions-list': ExtensionSummary[]
  'extension-revoke': boolean
}

type Check<T> = (value: unknown) => value is T
const isTrue = (value: unknown): value is true => value === true
const orNull =
  <T>(check: Check<T>) =>
  (value: unknown): value is T | null =>
    value === null || check(value)
const listOf =
  <T>(check: Check<T>) =>
  (value: unknown): value is T[] =>
    Array.isArray(value) && value.every(check)

const isSessionSummary = (value: unknown): value is SessionSummary =>
  isObject(value) &&
  isText(value.id, 64) &&
  isAmr(value.amr) &&
  isIp(value.ip) &&
  isAgent(value.agent) &&
  isDate(value.created_at) &&
  isDate(value.last_used_at) &&
  isDate(value.expires_at) &&
  typeof value.current === 'boolean'

const isExtensionSummary = (value: unknown): value is ExtensionSummary =>
  isObject(value) && isText(value.id, 64) && isAgent(value.agent) && isDate(value.created_at) && isDate(value.last_used_at)

const isCredentialStatus = (value: unknown): value is CredentialStatus =>
  isObject(value) && typeof value.password === 'boolean' && typeof value.totp === 'boolean'

const RESULT_CHECKS: { [A in LoginAction]: Check<LoginResults[A]> } = {
  status: (value): value is AuthStatus => isObject(value) && typeof value.setup_needed === 'boolean',
  login: isLoginResult,
  'login-totp': isNewSession,
  session: orNull(isSessionInfo),
  logout: isTrue,
  password: isTrue,
  'totp-begin': (value): value is TotpSetup => isObject(value) && isText(value.uri, 500) && isText(value.secret, 100),
  'totp-confirm': (value): value is { recovery_codes: string[] } =>
    isObject(value) && Array.isArray(value.recovery_codes) && value.recovery_codes.every(isRecovery),
  'totp-remove': isTrue,
  'reset-create': (value): value is ResetLink => isObject(value) && isToken(value.token) && isDate(value.expires_at),
  'reset-check': orNull((value): value is { username: string } => isObject(value) && isUsernameText(value.username)),
  'reset-use': isTrue,
  'users-status': (value): value is Record<string, CredentialStatus> =>
    isObject(value) && Object.entries(value).every(([id, status]) => isUserId(id) && isCredentialStatus(status)),
  'totp-disable': isTrue,
  confirm: isTrue,
  'sessions-list': listOf(isSessionSummary),
  'sessions-revoke': isTrue,
  'sessions-revoke-user': isTrue,
  'pair-create': (value): value is Pairing => isObject(value) && isPairingCode(value.code) && isDate(value.expires_at),
  'pair-use': (value): value is PairedExtension =>
    isObject(value) && isExtensionToken(value.token) && isUserId(value.user_id) && isUsernameText(value.username),
  extension: orNull((value): value is ExtensionOwner => isObject(value) && isText(value.id, 64) && isUserId(value.user_id)),
  'extensions-list': listOf(isExtensionSummary),
  'extension-revoke': isTrue,
}

// Whether a reply's result is what that action answers.
export const isLoginResultOf = <A extends LoginAction>(action: A, value: unknown): value is LoginResults[A] => RESULT_CHECKS[action](value)
