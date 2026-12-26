// Logged-out GraphQL calls to api.x.com, as the web makes them for a visitor:
// the web's public bearer plus a guest token from /1.1/guest/activate.json.
// No cookies, login or x-client-transaction-id are needed for these queries.

import { createCache, NetworkError, rawJson, renewable, type NetworkErrorCode } from '@social-apis/core/server'
import {
  GUEST_TOKEN_TTL_MS,
  REQUEST_TIMEOUT_MS,
  RESPONSE_CACHE_SIZE,
  RESPONSE_TTL_MS,
  USER_AGENT,
  WEB_BEARER,
  X_API_URL,
  X_BASE_URL,
} from './consts'

// X's errors. rate_limited: X limits each guest token (and IP) per 15 minutes; it passes.
export class XApiError extends NetworkError {
  constructor(message: string, code: NetworkErrorCode = 'upstream') {
    super('X', message, code)
  }
}

export type GraphqlQuery = { name: string; id: string }

const baseHeaders = (language = 'es') => ({
  authorization: `Bearer ${WEB_BEARER}`,
  'user-agent': USER_AGENT,
  origin: X_BASE_URL,
  referer: `${X_BASE_URL}/`,
  'x-twitter-active-user': 'yes',
  'x-twitter-client-language': language,
})

const activateGuest = async () => {
  const response = await fetch(`${X_API_URL}/1.1/guest/activate.json`, {
    method: 'POST',
    headers: baseHeaders(),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  if (response.status === 429) throw new XApiError('X is limiting guest tokens', 'rate_limited')
  const body = (await response.json().catch(() => null)) as { guest_token?: string } | null
  if (!response.ok || !body?.guest_token) throw new XApiError(`guest/activate: HTTP ${response.status}`)
  return body.guest_token
}

const guestToken = renewable(activateGuest, GUEST_TOKEN_TTL_MS)

// Successful answers, for RESPONSE_TTL_MS.
const cache = createCache({ ttlMs: RESPONSE_TTL_MS, size: RESPONSE_CACHE_SIZE })

const request = async <T>(url: string, renew: boolean, language?: string): Promise<T> => {
  const token = await guestToken(renew)
  const response = await fetch(url, {
    headers: { ...baseHeaders(language), 'content-type': 'application/json', 'x-guest-token': token },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  const text = await response.text()
  let body: { data?: T; errors?: { message?: string; code?: number }[] } | null = null
  try {
    body = JSON.parse(text)
  } catch {
    // Not JSON: handled below.
  }

  // An expired, rejected or used-up guest token: once more with a new one.
  if ([401, 403, 429].includes(response.status) || body?.errors?.some((error) => error.code === 239)) {
    if (!renew) return request(url, true, language)
    if (response.status === 429) throw new XApiError('X is rate limiting this server', 'rate_limited')
  }
  if (!response.ok || !body?.data) {
    throw new XApiError(`${new URL(url).pathname.split('/').pop()}: ${body?.errors?.[0]?.message ?? `HTTP ${response.status}`}`)
  }
  return body.data
}

// One GraphQL query (persisted: X knows its text by `id`). Successful answers are
// cached for RESPONSE_TTL_MS. `language` is the one X answers for (some answers, like
// trends, depend on it).
export const graphql = <T>(
  query: GraphqlQuery,
  variables: Record<string, unknown>,
  { language }: { language?: string } = {},
): Promise<T> => {
  const url = `${X_API_URL}/graphql/${query.id}/${query.name}?${new URLSearchParams({ variables: JSON.stringify(variables) }).toString()}`
  return cache.get(`${language ?? 'es'} ${url}`, () => request<T>(url, false, language))
}

// The web's older REST API (api.x.com/1.1), with the same guest token: X's live videos
// (broadcasts) are only there. Answers are cached like the GraphQL ones.
export const rest = <T>(path: string): Promise<T> => {
  const load = async (renew: boolean): Promise<T> => {
    const token = await guestToken(renew)
    const response = await fetch(`${X_API_URL}${path}`, {
      headers: { ...baseHeaders(), 'x-guest-token': token },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    if ([401, 403, 429].includes(response.status) && !renew) return load(true)
    if (response.status === 429) throw new XApiError('X is rate limiting this server', 'rate_limited')
    if (!response.ok) throw new XApiError(`${path.split('?')[0]}: HTTP ${response.status}`)
    return rawJson<T>(response)
  }
  return cache.get(`rest ${path}`, () => load(false))
}
