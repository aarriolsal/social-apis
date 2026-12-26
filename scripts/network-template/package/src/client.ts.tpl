// How this package talks to __NAME__: its error, the cache and the request itself.
import { createCache, NetworkError, rawJson, type NetworkErrorCode } from '@social-apis/core/server'
import { BASE_URL, REQUEST_TIMEOUT_MS, RESPONSE_TTL_MS, USER_AGENT } from './consts'

export class __PASCAL__ApiError extends NetworkError {
  constructor(message: string, code: NetworkErrorCode = 'upstream') {
    super('__NAME__', message, code)
  }
}

const cache = createCache({ ttlMs: RESPONSE_TTL_MS })

// GET of its JSON; null for a 404. The same request at once is asked only once.
export const getJson = <T>(path: string) =>
  cache.get(path, async (): Promise<T | null> => {
    const response = await fetch(`${BASE_URL}${path}`, {
      headers: { 'user-agent': USER_AGENT, accept: 'application/json' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    if (response.status === 404) return null
    if (response.status === 429) throw new __PASCAL__ApiError('__NAME__ is limiting this server', 'rate_limited')
    if (!response.ok) throw new __PASCAL__ApiError(`${path}: HTTP ${response.status}`)
    return rawJson<T>(response)
  })
