// When this server's browser is not welcome on TikTok (in Docker TikTok answers its
// Chromium with captchas), what needs a browser is asked to another instance of this app
// running where Chrome does well (the host): TIKTOK_DELEGATE_URL. It answers with
// TikTok's own data (?raw=1), mapped here as if read locally.

import { AccountError, type AccountErrorCode } from '@social-apis/browser'
import { TikTokApiError } from './client'

const DELEGATE_URL = process.env.TIKTOK_DELEGATE_URL?.replace(/\/$/, '') || null
// Reading comments or several pages there can take a while (it also paces its requests).
const DELEGATE_TIMEOUT_MS = 90_000

export const delegating = () => DELEGATE_URL != null

type ErrorBody = { error?: string; message?: string; retry_after?: number | null }

// GET of /api/tiktok<path> on the other instance, raw: the data, or null for a 404.
export const delegate = async <T>(path: string): Promise<T | null> => {
  const url = `${DELEGATE_URL}/api/tiktok${path}${path.includes('?') ? '&' : '?'}raw=1`
  let response: Response
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(DELEGATE_TIMEOUT_MS) })
  } catch {
    throw new TikTokApiError(`The TikTok browser instance (${DELEGATE_URL}) is not answering`)
  }
  const body = (await response.json().catch(() => null)) as (T & ErrorBody) | null
  if (response.ok && body) return body
  if (response.status === 404) return null
  if (body?.error === 'captcha') throw new TikTokApiError(body.message ?? 'Captcha', 'captcha', body.retry_after ?? null)
  if (response.status === 412 || response.status === 409) {
    throw new AccountError(body?.message ?? 'TikTok account needed', (body?.error ?? 'account_required') as AccountErrorCode)
  }
  throw new TikTokApiError(
    body?.message ?? `TikTok browser instance: HTTP ${response.status}`,
    response.status === 503 ? 'rate_limited' : 'upstream',
  )
}
