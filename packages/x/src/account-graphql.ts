// X's GraphQL queries with the connected account: run from its headless Chrome, on x.com,
// as the web does (its session cookies, the ct0 cookie as CSRF token, the web's bearer).
// Logged in, some queries the visitor also has answer more: Global Trending gives a cursor
// for its next pages and combines a country with a topic, and GrokTags lists the topics
// trending now in a country or category. Answers are cached for a couple of minutes.

import { AccountError, markExpired, withAccount } from '@social-apis/browser'
import { createCache } from '@social-apis/core/server'
import { XApiError, type GraphqlQuery } from './client'
import { REQUEST_TIMEOUT_MS, WEB_BEARER, X_API_URL, X_BASE_URL } from './consts'

const cache = createCache({ ttlMs: 2 * 60 * 1000, size: 200 })

// An x.com page for the requests to come from (any one: it only gives the origin and cookies).
const HOME = `${X_BASE_URL}/i/jf/global-trending/home`

export const graphqlWithAccount = <T>(query: GraphqlQuery, variables: Record<string, unknown>, { language = 'en' } = {}): Promise<T> => {
  const url = `${X_API_URL}/graphql/${query.id}/${query.name}?${new URLSearchParams({ variables: JSON.stringify(variables) })}`
  return cache.get(`${language} ${url}`, () =>
    withAccount(
      'x',
      async (page) => {
        if (!/^https:\/\/(x|twitter)\.com\//.test(await page.url())) await page.goto(HOME)
        const answer = await page.evaluate<{ status: number; text: string }>(`(async () => {
          const csrf = document.cookie.match(/(?:^|; )ct0=([^;]+)/)?.[1] ?? ''
          const response = await fetch(${JSON.stringify(url)}, {
            credentials: 'include',
            signal: AbortSignal.timeout(${REQUEST_TIMEOUT_MS}),
            headers: {
              authorization: ${JSON.stringify(`Bearer ${WEB_BEARER}`)},
              'content-type': 'application/json',
              'x-csrf-token': csrf,
              'x-twitter-active-user': 'yes',
              'x-twitter-auth-type': 'OAuth2Session',
              'x-twitter-client-language': ${JSON.stringify(language)},
            },
          })
          return { status: response.status, text: await response.text() }
        })()`)
        if (answer.status === 401) {
          markExpired('x')
          throw new AccountError('X logged this account out: connect it again', 'session_expired')
        }
        if (answer.status === 429) throw new XApiError('X is rate limiting this account', 'rate_limited')
        let body: { data?: T; errors?: { message?: string }[] } | null = null
        try {
          body = JSON.parse(answer.text)
        } catch {
          // Not JSON: handled below.
        }
        if (answer.status !== 200 || !body?.data)
          throw new XApiError(`${query.name}: ${body?.errors?.[0]?.message ?? `HTTP ${answer.status}`}`)
        return body.data
      },
      { tab: 'x:api' },
    ),
  )
}
