import { useEffect, useState } from 'react'
import { t } from './i18n'
import { requestReauth } from './reauth'

export class ApiError extends Error {
  readonly status: number
  code: string | null = null
  // The server's own message (in English), for checks and debugging; `message` is for people.
  detail: string | null = null
  // Seconds the server asks to wait before trying again (rate limits), if any.
  retryAfter: number | null = null

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

// Responses are kept for the session so switching tabs or going back is instant.
const cache = new Map<string, unknown>()

// The app's own API answers what its routes say (same repo, same types): the web reads it as
// that type, as it would a function's result. A network's answer goes through rawJson instead.
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the reason is above: the server that answers is ours
export const ownAnswer = <T>(value: unknown) => value as T

const KNOWN_CODES = [
  'account_required',
  'session_expired',
  'busy',
  'captcha',
  'database_unavailable',
  'network_disabled',
  'endpoint_disabled',
  'forbidden',
  'backup_failed',
  'backup_unavailable',
  'service_unavailable',
  'confirm_mismatch',
  'username_taken',
  'last_admin',
  'default_user',
  'reauth_required',
] as const

// What to tell people, in the app's language: the server speaks English (codes and messages).
const describe = (status: number, code: string | null, detail: string) => {
  const known = KNOWN_CODES.find((item) => item === code)
  if (known) return t(`apiErrors.${known}`)
  const limited = code?.match(/^(.+) is limiting this server/)
  if (limited) return t('apiErrors.limited', { network: limited[1] })
  if (status === 502) return t('apiErrors.upstream', { detail })
  if (status === 400) return t('apiErrors.invalid', { detail })
  if (status >= 500) return t('apiErrors.server', { detail })
  return detail
}

// The session ended (signed out elsewhere, expired): the page reloads into the sign-in.
const sessionEnded = (status: number, body: { error?: unknown } | null) =>
  (status === 401 && body?.error === 'unauthenticated') || (status === 403 && body?.error === 'totp_required')

// The error a refused answer is: `error` is a code for some answers (account_required...);
// `message` explains it.
const apiError = (status: number, body: { error?: unknown; message?: unknown; retry_after?: unknown } | null) => {
  const code = typeof body?.error === 'string' ? body.error : null
  const detail = typeof body?.message === 'string' ? body.message : (code ?? `HTTP ${status}`)
  const error = new ApiError(describe(status, code, detail), status)
  error.code = code
  error.detail = detail
  error.retryAfter = typeof body?.retry_after === 'number' ? body.retry_after : null
  return error
}

const parse = async <T>(response: Response): Promise<T> => {
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const refused = typeof body === 'object' && body !== null ? body : null
    if (sessionEnded(response.status, refused)) window.location.reload()
    throw apiError(response.status, refused)
  }
  return ownAnswer<T>(body)
}

// Requests on their way, so parts of a page asking for the same path share one.
const pending = new Map<string, { promise: Promise<unknown>; users: number; controller: AbortController }>()

export const apiGet = async <T>(path: string, signal?: AbortSignal): Promise<T> => {
  if (cache.has(path)) return ownAnswer<T>(cache.get(path))
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
  let request = pending.get(path)
  if (!request) {
    const controller = new AbortController()
    const promise = fetch(path, { signal: controller.signal })
      .then((response) => parse<T>(response))
      .then((body) => {
        cache.set(path, body)
        return body
      })
      .finally(() => {
        if (pending.get(path) === request) pending.delete(path)
      })
    request = { promise, users: 0, controller }
    pending.set(path, request)
  }
  const shared = request
  shared.users++
  // Each caller can give up; the request is cancelled when all of them have.
  signal?.addEventListener('abort', () => {
    if (--shared.users > 0) return
    // Nobody waits for it: cancel it, and let the next caller start a new one.
    if (pending.get(path) === shared) pending.delete(path)
    shared.controller.abort()
  })
  return ownAnswer<T>(await shared.promise)
}

// Asked again each time, never from the cache: what changes while one looks (the accounts).
export const apiGetFresh = async <T>(path: string): Promise<T> => parse<T>(await fetch(path))

// An answer as it came, whatever it is, with how long it took (the explorer shows it whole).
export type RawAnswer = { url: string; status: number; ms: number; bytes: number; type: string; text: string | null }

export const apiRaw = async (path: string): Promise<RawAnswer> => {
  const started = performance.now()
  try {
    const response = await fetch(path)
    const type = response.headers.get('content-type')?.split(';')[0] ?? ''
    const buffer = await response.arrayBuffer()
    let text: string | null = null
    if (type.includes('json') || type.startsWith('text/')) {
      text = new TextDecoder().decode(buffer)
      try {
        text = JSON.stringify(JSON.parse(text), null, 2)
      } catch {
        // Not JSON: shown as it came.
      }
    }
    return { url: path, status: response.status, ms: Math.round(performance.now() - started), bytes: buffer.byteLength, type, text }
  } catch (error) {
    return { url: path, status: 0, ms: Math.round(performance.now() - started), bytes: 0, type: '', text: String(error) }
  }
}

// Requests that change something (never cached). Something dangerous asks first to confirm
// who one is (lib/reauth.ts) and is sent again.
export const apiSend = async <T>(method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> => {
  const send = () =>
    fetch(path, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  let response = await send()
  if (response.status === 403) {
    const code = await response
      .clone()
      .json()
      .then((answer: { error?: string }) => answer.error)
      .catch(() => null)
    if (code === 'reauth_required' && (await requestReauth())) response = await send()
  }
  return parse<T>(response)
}

// Forgets cached answers whose path starts with `prefix` (all with no prefix).
export const invalidate = (prefix = '') => {
  for (const key of cache.keys()) if (key.startsWith(prefix)) cache.delete(key)
}

export type ApiState<T> = { status: 'idle' } | { status: 'loading' } | { status: 'error'; error: ApiError } | { status: 'success'; data: T }

// Loads `path` (or nothing when it is null) and tracks its state. Changing `attempt`
// loads it again (errors are not cached, successes are).
export const useApi = <T>(path: string | null, attempt = 0): ApiState<T> => {
  const [state, setState] = useState<ApiState<T> & { key: string | null }>({ status: 'idle', key: null })
  const key = path ? `${attempt} ${path}` : null

  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    const current = `${attempt} ${path}`

    apiGet<T>(path, controller.signal)
      .then((data) => setState({ status: 'success', data, key: current }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        const apiError = error instanceof ApiError ? error : new ApiError(String(error), 0)
        setState({ status: 'error', error: apiError, key: current })
      })

    return () => controller.abort()
  }, [path, attempt])

  if (!key) return { status: 'idle' }
  // While the effect for a new path has not run yet, report loading instead of stale data.
  if (state.key !== key) return { status: 'loading' }
  return state
}

// Like useApi, but asked again every `everyMs` (fresh, not from the cache) while the page is
// visible; meanwhile the last answer stays on screen, so nothing flickers.
export const useLiveApi = <T>(path: string | null, everyMs: number): ApiState<T> => {
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!path) return
    // Opened again later: fresh, not what was seen last time.
    invalidate(path)
    const timer = setInterval(() => {
      if (document.hidden) return
      invalidate(path)
      setAttempt((count) => count + 1)
    }, everyMs)
    return () => clearInterval(timer)
  }, [path, everyMs])
  const state = useApi<T>(path, attempt)
  const [last, setLast] = useState<{ path: string; data: T } | null>(null)
  // Kept as soon as it arrives (state adjusted while rendering, as React suggests).
  if (state.status === 'success' && path && (last?.path !== path || last.data !== state.data)) setLast({ path, data: state.data })
  if (state.status === 'loading' && path && last?.path === path) return { status: 'success', data: last.data }
  return state
}

// Encodes a value for a path or query string of the API.
export const enc = encodeURIComponent

export const ACCOUNTS_PATH = '/api/accounts'

// Same endpoint with the untouched upstream response, for the "JSON" links.
export const rawUrl = (path: string) => `${path}${path.includes('?') ? '&' : '?'}raw=1`
