// Reads the data Instagram embeds in its public pages.
//
// Logged out, the GraphQL endpoint answers 401 "Please wait a few minutes" to
// anything that is not the real web app. But each page (profile, post,
// /popular/<keyword>) already contains the result of its Relay queries, resolved
// on the server, inside <script> tags like:
//   ["RelayPrefetchedStreamCache","next",[],["adp_<QueryName>RelayPreloader_<id>",{"__bbox":{"result":{"data":...}}}]]
// So one ordinary page view gives the same JSON the app would have fetched.

import { INSTAGRAM_BASE_URL, PAGE_CACHE_SIZE, PAGE_TTL_MS, REQUEST_TIMEOUT_MS, USER_AGENT } from './consts'

// login_required: Instagram asks to log in or wait; rate_limited: too many requests
// from this IP. Both pass after a while.
export type InstagramErrorCode = 'login_required' | 'rate_limited' | 'upstream'

export class InstagramApiError extends Error {
  code: InstagramErrorCode

  constructor(message: string, code: InstagramErrorCode = 'upstream') {
    super(message)
    this.name = 'InstagramApiError'
    this.code = code
  }
}

export type QueryResult = { data?: Record<string, unknown> | null; errors?: unknown[] }
// Results by query name, e.g. { PolarisLoggedOutDesktopWWWPostRootContentQuery: {...} }.
export type PageResults = Record<string, QueryResult>

const MARKER = /\["RelayPrefetchedStreamCache","next",\[\],\["adp_([A-Za-z0-9]+?)RelayPreloader_[^"]*",/g

// End index (exclusive) of the JSON value starting at `start`, honoring strings.
const jsonEnd = (text: string, start: number) => {
  let depth = 0
  let inString = false
  for (let index = start; index < text.length; index++) {
    const char = text[index]
    if (inString) {
      if (char === '\\') index++
      else if (char === '"') inString = false
    } else if (char === '"') inString = true
    else if (char === '{' || char === '[') depth++
    else if (char === '}' || char === ']') {
      depth--
      if (depth === 0) return index + 1
    }
  }
  return -1
}

export const extractResults = (html: string): PageResults => {
  const results: PageResults = {}
  for (const match of html.matchAll(MARKER)) {
    const start = (match.index ?? 0) + match[0].length
    const end = jsonEnd(html, start)
    if (end < 0) continue
    try {
      const payload = JSON.parse(html.slice(start, end))
      const result = payload?.__bbox?.result
      if (result) results[match[1]] = result
    } catch {
      // A block we cannot read: skip it, the caller checks for what it needs.
    }
  }
  return results
}

const cache = new Map<string, { at: number; results: Promise<PageResults> }>()

const download = async (path: string): Promise<PageResults> => {
  const response = await fetch(`${INSTAGRAM_BASE_URL}${path}`, {
    headers: {
      'user-agent': USER_AGENT,
      accept: 'text/html,application/xhtml+xml',
      'accept-language': 'es-ES,es;q=0.9,en;q=0.8',
      // Without the navigation headers Instagram serves a page without the data.
      'sec-fetch-dest': 'document',
      'sec-fetch-mode': 'navigate',
      'sec-fetch-site': 'none',
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })

  if (new URL(response.url).pathname.startsWith('/accounts/login')) {
    throw new InstagramApiError('Instagram is asking to log in (too many requests from this IP?)', 'login_required')
  }
  if (response.status === 404) return {}
  if (!response.ok) throw new InstagramApiError(`Instagram answered ${response.status} for ${path}`)

  const html = await response.text()
  rememberSession(html, response.headers.get('set-cookie'), path)
  return extractResults(html)
}

// ------------------------------------------------------------------ session
// What /api/graphql needs from a page visit: the LSD token in the HTML and the
// csrftoken cookie. No login involved.

export type Session = { lsd: string; csrf: string; referer: string; at: number }

const SESSION_TTL_MS = 30 * 60 * 1000
let session: Session | null = null

const rememberSession = (html: string, setCookie: string | null, path: string) => {
  const lsd = html.match(/"LSD",\[\],\{"token":"([^"]+)"/)?.[1]
  const csrf = setCookie?.match(/csrftoken=([^;,\s]+)/)?.[1] ?? session?.csrf
  if (lsd && csrf) session = { lsd, csrf, referer: `${INSTAGRAM_BASE_URL}${path}`, at: Date.now() }
}

// A fresh session, visiting `path` again (bypassing the cache) when there is none.
export const getSession = async (path: string, forceNew = false): Promise<Session> => {
  if (!forceNew && session && Date.now() - session.at < SESSION_TTL_MS) return session
  cache.delete(path)
  await fetchPage(path)
  if (!session) throw new InstagramApiError('Could not get an Instagram session token from the page')
  return session
}

// Results of the queries embedded in an Instagram page. Cached for PAGE_TTL_MS,
// and concurrent calls for the same page share one request.
export const fetchPage = (path: string): Promise<PageResults> => {
  const cached = cache.get(path)
  if (cached && Date.now() - cached.at < PAGE_TTL_MS) return cached.results

  const results = download(path)
  cache.set(path, { at: Date.now(), results })
  // Failures, and pages that came without data, are not cached: Instagram sometimes
  // serves the bare app shell (e.g. when it is limiting this IP), and that must not
  // look like "not found" for the next five minutes.
  results.then(
    (found) => {
      if (!Object.keys(found).length && cache.get(path)?.results === results) cache.delete(path)
    },
    () => cache.delete(path),
  )

  // Drop the oldest entries (Map keeps insertion order).
  while (cache.size > PAGE_CACHE_SIZE) cache.delete(cache.keys().next().value!)
  return results
}
