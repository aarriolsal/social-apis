// The sign-in (/api/auth/…): whether there's a login, whether someone is signed in, and the
// steps. The session itself is an HttpOnly cookie: this code never sees it.

import { ApiError, apiSend } from './api'
import { t } from './i18n'

export type SessionState = { login: boolean; signed_in: boolean; needs_totp: boolean; setup_needed: boolean }

const OPEN: SessionState = { login: false, signed_in: true, needs_totp: false, setup_needed: false }

let known: SessionState = OPEN

// Asked before the app loads (main.tsx). If it doesn't answer, the app loads and its own
// requests say what's wrong.
export const loadSession = (): Promise<SessionState> =>
  fetch('/api/auth/session')
    .then((response) => (response.ok ? (response.json() as Promise<SessionState>) : OPEN))
    .catch(() => OPEN)
    .then((state) => (known = state))

// Whether there's a login here (as it was when the app loaded).
export const hasLogin = () => known.login

export const signIn = (username: string, password: string) =>
  apiSend<{ step: 'totp' | 'done'; needs_totp?: boolean }>('POST', '/api/auth/login', { username, password })

export const signInWithCode = (answer: { code: string } | { recovery: string }) =>
  apiSend<{ step: 'done' }>('POST', '/api/auth/login/totp', answer)

export const signOut = () => apiSend<{ ok: true }>('POST', '/api/auth/logout')

export const changePassword = (current: string, next: string) => apiSend<{ ok: true }>('POST', '/api/auth/password', { current, next })

export const beginTotp = () => apiSend<{ qr: string; secret: string }>('POST', '/api/auth/totp/begin')
export const confirmTotp = (code: string) => apiSend<{ recovery_codes: string[] }>('POST', '/api/auth/totp/confirm', { code })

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
