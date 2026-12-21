import { useEffect, useState } from 'react'

export class ApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

// Responses are kept for the session so switching tabs or going back is instant.
const cache = new Map<string, unknown>()

export const apiGet = async <T>(path: string, signal?: AbortSignal): Promise<T> => {
  if (cache.has(path)) return cache.get(path) as T

  const response = await fetch(path, { signal })
  const body = await response.json().catch(() => null)
  if (!response.ok) {
    throw new ApiError(body?.message ?? body?.error ?? `HTTP ${response.status}`, response.status)
  }

  cache.set(path, body)
  return body as T
}

export type ApiState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; error: ApiError }
  | { status: 'success'; data: T }

// Loads `path` (or nothing when it is null) and tracks its state.
export const useApi = <T>(path: string | null): ApiState<T> => {
  const [state, setState] = useState<ApiState<T> & { path: string | null }>({ status: 'idle', path: null })

  useEffect(() => {
    if (!path) return
    const controller = new AbortController()

    apiGet<T>(path, controller.signal)
      .then((data) => setState({ status: 'success', data, path }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        const apiError = error instanceof ApiError ? error : new ApiError(String(error), 0)
        setState({ status: 'error', error: apiError, path })
      })

    return () => controller.abort()
  }, [path])

  if (!path) return { status: 'idle' }
  // While the effect for a new path has not run yet, report loading instead of stale data.
  if (state.path !== path) return { status: 'loading' }
  return state
}

const enc = encodeURIComponent

// Endpoints of the API server (apps/api), under /api/threads.
export const threadsApi = {
  userByName: (username: string) => `/api/threads/users?userName=${enc(username)}`,
  userThreads: (id: string) => `/api/threads/users/${enc(id)}/threads`,
  userReplies: (id: string) => `/api/threads/users/${enc(id)}/replies`,
  userMedia: (id: string) => `/api/threads/users/${enc(id)}/media`,
  userReposts: (id: string) => `/api/threads/users/${enc(id)}/reposts`,
  userInterests: (id: string) => `/api/threads/users/${enc(id)}/interests`,
  userLinks: (id: string) => `/api/threads/users/${enc(id)}/links`,
  post: (idOrCode: string) => `/api/threads/posts/${enc(idOrCode)}`,
  postReplies: (idOrCode: string) => `/api/threads/posts/${enc(idOrCode)}/replies`,
  postParents: (idOrCode: string) => `/api/threads/posts/${enc(idOrCode)}/parents`,
  postRelated: (idOrCode: string) => `/api/threads/posts/${enc(idOrCode)}/related`,
  search: (query: string) => `/api/threads/search?q=${enc(query)}`,
  searchUsers: (query: string) => `/api/threads/search/users?q=${enc(query)}`,
  tag: (tag: string) => `/api/threads/tags/${enc(tag)}`,
  tagProfiles: (tag: string) => `/api/threads/tags/${enc(tag)}/profiles`,
}

// Same endpoint with the untouched upstream response, for the "JSON" links.
export const rawUrl = (path: string) => `${path}${path.includes('?') ? '&' : '?'}raw=1`
