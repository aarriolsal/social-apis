// Logged-out GraphQL calls to threads.com, as its web makes them for a visitor: the
// query's doc_id plus the LSD token a public page carries. No cookies or login.

import { log as rootLog } from '@social-apis/runtime'
import { createCache, NetworkError, renewable, type NetworkErrorCode } from '@social-apis/core/server'
import {
  GRAPHQL_ENDPOINT,
  REQUEST_TIMEOUT_MS,
  RESPONSE_CACHE_SIZE,
  RESPONSE_TTL_MS,
  SESSION_BOOTSTRAP_URL,
  SESSION_TTL_MS,
  THREADS_APP_ID,
  USER_AGENT,
} from './consts'
import type { ThreadsQuery } from './queries'
import type { ThreadsGraphQLResponse } from './types'

// Threads' errors (`details`: its GraphQL errors, for debugging).
export class ThreadsApiError extends NetworkError {
  constructor(message: string, code: NetworkErrorCode = 'upstream', details?: unknown) {
    super('Threads', message, code, null, details)
  }
}

const log = rootLog.child({ component: 'threads' })

// GraphQL error code Threads returns for "User not found" / "Media not found".
const THREADS_NOT_FOUND_CODE = 4630004

// Threads rejects GraphQL calls without a valid LSD token: the current one is read from a
// public page.
const lsdToken = renewable(async () => {
  const response = await fetch(SESSION_BOOTSTRAP_URL, {
    headers: { 'user-agent': USER_AGENT },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  if (!response.ok) throw new ThreadsApiError(`Could not open a Threads session (HTTP ${response.status})`)
  const lsd = (await response.text()).match(/"LSD",\[\],\{"token":"([^"]+)"/)?.[1]
  if (!lsd) throw new ThreadsApiError('Could not find the LSD token in the Threads page')
  return lsd
}, SESSION_TTL_MS)

// Successful answers, for RESPONSE_TTL_MS.
const cache = createCache({ ttlMs: RESPONSE_TTL_MS, size: RESPONSE_CACHE_SIZE })

const buildVariables = (query: ThreadsQuery, variables: Record<string, unknown>) => {
  const provided = Object.fromEntries(query.providers.map((name) => [`__relay_internal__pv__${name}relayprovider`, false]))
  return { ...provided, ...variables }
}

const request = async <T extends ThreadsGraphQLResponse>(
  query: ThreadsQuery,
  variables: Record<string, unknown>,
  renew: boolean,
): Promise<T> => {
  const lsd = await lsdToken(renew)
  log.debug('Threads request', { query: query.friendlyName, variables })

  const response = await fetch(GRAPHQL_ENDPOINT, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      'user-agent': USER_AGENT,
      'x-ig-app-id': THREADS_APP_ID,
      'x-fb-lsd': lsd,
      'x-fb-friendly-name': query.friendlyName,
      'sec-fetch-site': 'same-origin',
    },
    body: new URLSearchParams({
      lsd,
      variables: JSON.stringify(buildVariables(query, variables)),
      doc_id: query.docId,
      fb_api_caller_class: 'RelayModern',
      fb_api_req_friendly_name: query.friendlyName,
      server_timestamps: 'true',
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  const json = (await response.json().catch(() => null)) as T | null

  // Threads reports unknown users/posts as an error; callers turn the empty data into a 404.
  if (json?.errors?.some((error) => error.code === THREADS_NOT_FOUND_CODE)) return { ...json, data: null }

  if (!response.ok || !json || (json.errors?.length && !json.data)) {
    // An expired LSD token is the most common cause: once more with a new one.
    if (!renew) return request<T>(query, variables, true)
    if (response.status === 429) throw new ThreadsApiError('Threads is limiting this server', 'rate_limited', json?.errors)
    throw new ThreadsApiError(`Threads ${query.friendlyName} failed (HTTP ${response.status})`, 'upstream', json?.errors)
  }
  return json
}

// One GraphQL query (persisted: Threads knows its text by doc_id). Answers are cached for
// RESPONSE_TTL_MS.
export const graphql = <T extends ThreadsGraphQLResponse>(query: ThreadsQuery, variables: Record<string, unknown>): Promise<T> =>
  cache.get(`${query.docId} ${JSON.stringify(variables)}`, () => request<T>(query, variables, false))
