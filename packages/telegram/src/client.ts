// Logged-out reading of t.me: the public pages Telegram serves to anyone (a profile's card,
// a channel's web preview, the post and comments widgets). No cookies, login or API keys.

import { log as rootLog } from '@social-apis/runtime'
import { createCache, NetworkError, type NetworkErrorCode } from '@social-apis/core/server'
import { REQUEST_TIMEOUT_MS, RESPONSE_CACHE_SIZE, RESPONSE_TTL_MS, TELEGRAM_URL, USER_AGENT } from './consts'
import type { TelegramPage } from './types'

// Telegram's errors. rate_limited: it is limiting this server's IP for a while.
export class TelegramApiError extends NetworkError {
  constructor(message: string, code: NetworkErrorCode = 'upstream') {
    super('Telegram', message, code)
  }
}

const log = rootLog.child({ component: 'telegram' })

// Successful pages, for RESPONSE_TTL_MS.
const cache = createCache({ ttlMs: RESPONSE_TTL_MS, size: RESPONSE_CACHE_SIZE })

const load = async (path: string): Promise<TelegramPage> => {
  log.debug('Telegram request', { path })
  const response = await fetch(`${TELEGRAM_URL}${path}`, {
    headers: { 'user-agent': USER_AGENT, 'accept-language': 'en-US,en;q=0.9', accept: 'text/html' },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  if (response.status === 429) throw new TelegramApiError('Telegram is limiting this server', 'rate_limited')
  if (!response.ok) throw new TelegramApiError(`${path.split('?')[0]}: HTTP ${response.status}`)
  return { url: response.url, html: await response.text() }
}

// A page of t.me (`path` with its query), cached.
export const page = (path: string) => cache.get(path, () => load(path))
