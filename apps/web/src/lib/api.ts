import { useEffect, useState } from 'react'

export class ApiError extends Error {
  readonly status: number
  code: string | null = null
  // Seconds the server asks to wait before trying again (captcha), if any.
  retryAfter: number | null = null

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

// Responses are kept for the session so switching tabs or going back is instant.
const cache = new Map<string, unknown>()

// Fired when the server answers 401: the app's session ended (see AuthGate).
export const AUTH_EVENT = 'social-apis:auth-required'

const parse = async <T>(response: Response): Promise<T> => {
  const body = await response.json().catch(() => null)
  if (response.status === 401 && body?.error === 'Login required') window.dispatchEvent(new Event(AUTH_EVENT))
  if (!response.ok) {
    // `error` is a code for some answers (account_required...): the message explains it.
    const error = new ApiError(body?.message ?? body?.error ?? `HTTP ${response.status}`, response.status)
    error.code = typeof body?.error === 'string' ? body.error : null
    error.retryAfter = typeof body?.retry_after === 'number' ? body.retry_after : null
    throw error
  }
  return body as T
}

export const apiGet = async <T>(path: string, signal?: AbortSignal): Promise<T> => {
  if (cache.has(path)) return cache.get(path) as T
  const body = await parse<T>(await fetch(path, { signal }))
  cache.set(path, body)
  return body
}

// Requests that change something (never cached).
export const apiSend = async <T>(method: 'POST' | 'DELETE', path: string, body?: unknown): Promise<T> =>
  parse<T>(
    await fetch(path, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  )

// Forgets cached answers whose path starts with `prefix` (all with no prefix).
export const invalidate = (prefix = '') => {
  for (const key of cache.keys()) if (key.startsWith(prefix)) cache.delete(key)
}

export type ApiState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; error: ApiError }
  | { status: 'success'; data: T }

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
  search: (query: string, sort?: 'top' | 'recent') =>
    `/api/threads/search?q=${enc(query)}${sort ? `&sort=${sort}` : ''}`,
  searchUsers: (query: string) => `/api/threads/search/users?q=${enc(query)}`,
  searchTags: (query: string) => `/api/threads/search/tags?q=${enc(query)}`,
  tag: (tag: string) => `/api/threads/tags/${enc(tag)}`,
  tagProfiles: (tag: string) => `/api/threads/tags/${enc(tag)}/profiles`,
}

// Endpoints under /api/instagram.
export const instagramApi = {
  user: (username: string) => `/api/instagram/users/${enc(username)}`,
  userPosts: (username: string, after: string) => `/api/instagram/users/${enc(username)}/posts?after=${enc(after)}`,
  post: (codeOrId: string) => `/api/instagram/posts/${enc(codeOrId)}`,
  popular: (keyword: string) => `/api/instagram/popular/${enc(keyword)}`,
  searchUsers: (query: string) => `/api/instagram/search/users?q=${enc(query)}`,
  similar: (username: string) => `/api/instagram/users/${enc(username)}/similar`,
  related: (code: string, after?: string) =>
    `/api/instagram/posts/${enc(code)}/related${after ? `?after=${enc(after)}` : ''}`,
  location: (id: string) => `/api/instagram/locations/${enc(id)}`,
}

// Endpoints under /api/x.
export const xApi = {
  user: (username: string) => `/api/x/users/${enc(username)}`,
  userPosts: (username: string, sort: 'recent' | 'top' = 'recent') => `/api/x/users/${enc(username)}/posts?sort=${sort}`,
  post: (id: string) => `/api/x/posts/${enc(id)}`,
  community: (id: string) => `/api/x/communities/${enc(id)}`,
  communityPosts: (id: string) => `/api/x/communities/${enc(id)}/posts`,
  userHighlights: (username: string, cursor?: string) =>
    `/api/x/users/${enc(username)}/highlights${cursor ? `?cursor=${enc(cursor)}` : ''}`,
  trending: (period: 'day' | 'week' | 'month' = 'day', lang = 'es', { place, topic }: { place?: string | null; topic?: string | null } = {}) =>
    `/api/x/trending?period=${period}&lang=${enc(lang)}${place ? `&place=${enc(place)}` : ''}${topic ? `&topic=${enc(topic)}` : ''}`,
  trendingPlaces: () => '/api/x/trending/places',
  communityMedia: (id: string) => `/api/x/communities/${enc(id)}/media`,
  article: (postId: string) => `/api/x/posts/${enc(postId)}/article`,
  broadcast: (id: string) => `/api/x/broadcasts/${enc(id)}`,
  space: (id: string) => `/api/x/spaces/${enc(id)}`,
  nbaGames: () => '/api/x/sports/nba/games',
  nflGames: () => '/api/x/sports/nfl/games',
  nflStandings: () => '/api/x/sports/nfl/standings',
  searchUsers: (query: string) => `/api/x/search/users?q=${enc(query)}`,
  // Needs an X account connected in Accounts.
  search: (query: string, type: 'top' | 'latest' | 'people' | 'media' = 'top') => `/api/x/search?q=${enc(query)}&type=${type}`,
}

export const tiktokApi = {
  user: (username: string) => `/api/tiktok/users/${enc(username)}`,
  video: (id: string) => `/api/tiktok/videos/${enc(id)}`,
  // The MP4 file, through the server (TikTok's files need its cookies).
  media: (id: string) => `/api/tiktok/videos/${enc(id)}/media`,
  categories: () => '/api/tiktok/explore/categories',
  // Each call brings other videos: `batch` only makes the web ask again.
  explore: (category = 120, batch = 0) => `/api/tiktok/explore?category=${category}${batch ? `&batch=${batch}` : ''}`,
  live: () => '/api/tiktok/live',
  // Read in a headless Chrome on the server: a few seconds each.
  userVideos: (username: string, page = 1) => `/api/tiktok/users/${enc(username)}/videos${page > 1 ? `?page=${page}` : ''}`,
  comments: (id: string) => `/api/tiktok/videos/${enc(id)}/comments`,
  related: (id: string) => `/api/tiktok/videos/${enc(id)}/related`,
  // Needs a TikTok account connected in Accounts.
  search: (query: string, type: 'top' | 'videos' | 'users' = 'top') => `/api/tiktok/search?q=${enc(query)}&type=${type}`,
}

export const ACCOUNTS_PATH = '/api/accounts'

// Same endpoint with the untouched upstream response, for the "JSON" links.
export const rawUrl = (path: string) => `${path}${path.includes('?') ? '&' : '?'}raw=1`
