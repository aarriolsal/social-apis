// The sign-in (/api/auth/…): whether there's a login, whether someone is signed in, and the
// steps. The session itself is an HttpOnly cookie: this code never sees it.

import { ApiError, apiSend, ownAnswer } from './api'
import { t } from './i18n'

export type SessionState = { login: boolean; signed_in: boolean; needs_totp: boolean; setup_needed: boolean; totp: boolean }

const OPEN: SessionState = { login: false, signed_in: true, needs_totp: false, setup_needed: false, totp: false }

let known: SessionState = OPEN

// Asked before the app loads (main.tsx). If it doesn't answer, the app loads and its own
// requests say what's wrong.
export const loadSession = (): Promise<SessionState> =>
  fetch('/api/auth/session')
    .then((response) => (response.ok ? response.json().then((data) => ownAnswer<SessionState>(data)) : OPEN))
    .catch(() => OPEN)
    .then((state) => (known = state))

// Whether there's a login here (as it was when the app loaded).
export const hasLogin = () => known.login
// Whether the user has a second factor; asked again after turning it on or off.
export const hasTotp = () => known.totp
export const refreshSession = () => loadSession()

export const signIn = (username: string, password: string) =>
  apiSend<{ step: 'totp' | 'done'; needs_totp?: boolean }>('POST', '/api/auth/login', { username, password })

export const signInWithCode = (answer: { code: string } | { recovery: string }) =>
  apiSend<{ step: 'done' }>('POST', '/api/auth/login/totp', answer)

export const signOut = () => apiSend<{ ok: true }>('POST', '/api/auth/logout')

export const changePassword = (current: string, next: string) => apiSend<{ ok: true }>('POST', '/api/auth/password', { current, next })

export const beginTotp = () => apiSend<{ qr: string; secret: string }>('POST', '/api/auth/totp/begin')
export const confirmTotp = (code: string) => apiSend<{ recovery_codes: string[] }>('POST', '/api/auth/totp/confirm', { code })

export const disableTotp = (password: string, code: string) => apiSend<{ ok: true }>('POST', '/api/auth/totp/disable', { password, code })
export const confirmIdentity = (password: string, code?: string) =>
  apiSend<{ ok: true }>('POST', '/api/auth/confirm', { password, ...(code ? { code } : {}) })

// One of the user's sessions, as /api/auth/sessions lists them.
export type SessionItem = {
  id: string
  amr: string[]
  ip: string
  agent: string
  created_at: string
  last_used_at: string
  expires_at: string
  current: boolean
}
export const SESSIONS_PATH = '/api/auth/sessions'
export const endSession = (id: string) => apiSend<{ ok: true }>('DELETE', `${SESSIONS_PATH}/${encodeURIComponent(id)}`)
export const endOtherSessions = () => apiSend<{ ok: true }>('POST', `${SESSIONS_PATH}/end-others`)

export type ExtensionItem = { id: string; agent: string; created_at: string; last_used_at: string }
export const EXTENSIONS_PATH = '/api/auth/extensions'
export const pairExtension = () => apiSend<{ code: string; expires_at: string }>('POST', '/api/auth/pair')
export const revokeExtension = (id: string) => apiSend<{ ok: true }>('DELETE', `${EXTENSIONS_PATH}/${encodeURIComponent(id)}`)

// A browser and system, readable, from a user agent (for «your sessions»).
export const describeAgent = (agent: string) => {
  const browser = /Edg\//.test(agent)
    ? 'Edge'
    : /OPR\//.test(agent)
      ? 'Opera'
      : /Firefox\//.test(agent)
        ? 'Firefox'
        : /Chrome\//.test(agent)
          ? 'Chrome'
          : /Safari\//.test(agent)
            ? 'Safari'
            : null
  const system = /Android/.test(agent)
    ? 'Android'
    : /iPhone|iPad/.test(agent)
      ? 'iOS'
      : /Windows/.test(agent)
        ? 'Windows'
        : /Mac OS X/.test(agent)
          ? 'macOS'
          : /Linux/.test(agent)
            ? 'Linux'
            : null
  return [browser, system].filter(Boolean).join(' · ') || null
}

export const checkReset = (token: string) => apiSend<{ username: string }>('POST', '/api/auth/reset/check', { token })
export const resetPassword = (token: string, password: string) => apiSend<{ ok: true }>('POST', '/api/auth/reset', { token, password })

const CODES = [
  'invalid_credentials',
  'too_many_attempts',
  'invalid_code',
  'expired',
  'invalid_token',
  'totp_exists',
  'too_short',
  'too_long',
  'too_common',
  'like_username',
  'totp_required',
  'totp_missing',
  'not_found',
] as const

// What went wrong, in the user's language.
export const authError = (error: unknown) => {
  if (!(error instanceof ApiError)) return t('auth.errors.unknown')
  const code = CODES.find((each) => each === error.code)
  if (code === 'too_many_attempts') return t('auth.errors.too_many_attempts', { seconds: error.retryAfter ?? 60 })
  return code ? t(`auth.errors.${code}`) : error.message
}

// The QR code the server drew, as an image.
export const qrImage = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
