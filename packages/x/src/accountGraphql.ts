// X's GraphQL queries with the connected account: plain requests from the server, with
// the headers x.com sends logged in (the session's cookies, ct0 as CSRF token, the web's
// bearer). Logged in, some queries answer more than to a visitor: Global Trending gives a
// cursor for its next pages and combines a country with a topic, GrokTags lists the topics
// trending now, and profiles and replies have every tab and order. X renews ct0 in its
// answers (`set-cookie`): it's kept, as the web does. Answers are cached for a couple of
// minutes, apart for each user (each with their own account).

import { AccountError, markExpired, sessionOf, updateSession, cookieHeader } from '@social-apis/accounts'
import { createCache, requestUser } from '@social-apis/core/server'
import { XApiError, type GraphqlQuery } from './client'
import { REQUEST_TIMEOUT_MS, USER_AGENT, WEB_BEARER, X_API_URL, X_BASE_URL } from './consts'

const cache = createCache({ ttlMs: 2 * 60 * 1000, size: 200 })

const request = async <T>(query: GraphqlQuery, url: string, language: string, payload?: string): Promise<T> => {
  const cookies = sessionOf('x')
  const response = await fetch(url, {
    ...(payload ? { method: 'POST', body: payload } : {}),
    headers: {
      authorization: `Bearer ${WEB_BEARER}`,
      'user-agent': USER_AGENT,
      origin: X_BASE_URL,
      referer: `${X_BASE_URL}/`,
      cookie: cookieHeader(cookies),
      'content-type': 'application/json',
      'x-csrf-token': cookies.ct0 ?? '',
      'x-twitter-active-user': 'yes',
      'x-twitter-auth-type': 'OAuth2Session',
      'x-twitter-client-language': language,
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  updateSession('x', response.headers.getSetCookie())
  if (response.status === 401) {
    markExpired('x')
    throw new AccountError('X logged this account out: connect it again', 'session_expired')
  }
  if (response.status === 429) throw new XApiError('X is rate limiting this account', 'rate_limited')
  const text = await response.text()
  let body: { data?: T; errors?: { message?: string }[] } | null = null
  try {
    body = JSON.parse(text)
  } catch {
    // Not JSON: handled below.
  }
  if (response.status !== 200 || !body?.data)
    throw new XApiError(`${query.name}: ${body?.errors?.[0]?.message ?? `HTTP ${response.status}`}`)
  return body.data
}

// `post`: as x.com asks some (its home), with the variables in the body.
export const graphqlWithAccount = <T>(
  query: GraphqlQuery,
  variables: Record<string, unknown>,
  { language = 'en', post = false } = {},
): Promise<T> => {
  if (post) {
    const url = `${X_API_URL}/graphql/${query.id}/${query.name}`
    const payload = JSON.stringify({ queryId: query.id, variables })
    return cache.get(`${requestUser()} ${language} ${url} ${payload}`, () => request<T>(query, url, language, payload))
  }
  const url = `${X_API_URL}/graphql/${query.id}/${query.name}?${new URLSearchParams({ variables: JSON.stringify(variables) }).toString()}`
  return cache.get(`${requestUser()} ${language} ${url}`, () => request<T>(query, url, language))
}
