// Logged-out calls to tiktok.com, as its web makes them for a visitor: pages whose HTML
// carries their data (__UNIVERSAL_DATA_FOR_REHYDRATION__) and the few JSON endpoints that
// answer without the web's signatures. Both need the anonymous visitor cookie (ttwid)
// TikTok sets on the first visit, nothing else.

import { sessionHeader, updateSession } from '@social-apis/accounts'
import { createCache, NetworkError, type NetworkErrorCode, rawData, renewable, requestUser } from '@social-apis/core/server'
import { REQUEST_TIMEOUT_MS, RESPONSE_CACHE_SIZE, RESPONSE_TTL_MS, TIKTOK_URL, USER_AGENT, VISITOR_TTL_MS, WEB_PARAMS } from './consts'

// TikTok's errors. rate_limited: it answers empty to this server for a while.
export class TikTokApiError extends NetworkError {
  constructor(message: string, code: NetworkErrorCode = 'upstream', retryAfter: number | null = null) {
    super('TikTok', message, code, { retryAfter })
  }
}

const headers = (cookie: string) => ({
  'user-agent': USER_AGENT,
  'accept-language': 'es-ES,es;q=0.9',
  referer: `${TIKTOK_URL}/`,
  cookie,
})

const remember = (jar: Map<string, string>, response: Response) => {
  for (const cookie of response.headers.getSetCookie()) {
    const [pair] = cookie.split(';')
    const at = pair.indexOf('=')
    if (at > 0) jar.set(pair.slice(0, at).trim(), pair.slice(at + 1).trim())
  }
}

const newVisitor = async () => {
  const response = await fetch(`${TIKTOK_URL}/explore`, {
    headers: { 'user-agent': USER_AGENT, 'accept-language': 'es-ES,es;q=0.9' },
    redirect: 'manual',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  await response.body?.cancel()
  const jar = new Map<string, string>()
  remember(jar, response)
  if (!jar.has('ttwid')) throw new TikTokApiError(`No visitor cookie (HTTP ${response.status})`)
  return jar
}

// The anonymous visitor's cookies: ttwid from the first visit, plus what later pages set
// (tt_chain_token, which video files need). Never logged or returned.
const visitorJar = renewable(newVisitor, VISITOR_TTL_MS)

const cookieHeader = (jar: Map<string, string>) => [...jar].map(([name, value]) => `${name}=${value}`).join('; ')

// Successful answers are kept for RESPONSE_TTL_MS: a page asks the same thing several times.
const cache = createCache({ ttlMs: RESPONSE_TTL_MS, size: RESPONSE_CACHE_SIZE })

export type PageScope = Record<string, unknown>

const REHYDRATION = /<script[^>]*id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/

const loadPage = async (path: string, renew: boolean): Promise<PageScope | null> => {
  const jar = await visitorJar(renew)
  const response = await fetch(`${TIKTOK_URL}${path}`, {
    headers: headers(cookieHeader(jar)),
    redirect: 'manual',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  remember(jar, response)
  // Unknown pages redirect to /404 or the home feed (sometimes a known one too, once: retried).
  if (response.status >= 300 && response.status < 400) {
    await response.body?.cancel()
    if (!renew) return loadPage(path, true)
    return null
  }
  if (!response.ok) throw new TikTokApiError(`${path}: HTTP ${response.status}`)
  const html = await response.text()
  const match = html.match(REHYDRATION)
  if (!match) {
    if (!renew) return loadPage(path, true)
    throw new TikTokApiError(`${path}: no page data`, 'rate_limited')
  }
  const data = rawData<{ __DEFAULT_SCOPE__?: PageScope }>(JSON.parse(match[1]))
  return data.__DEFAULT_SCOPE__ ?? null
}

// The data the web embeds in a page (its __DEFAULT_SCOPE__), or null when the page does not
// exist. `fresh`: load it again (and refresh the cookies it sets).
export const page = (path: string, { fresh = false } = {}) => {
  if (fresh) cache.delete(`page ${path}`)
  return cache.get(`page ${path}`, () => loadPage(path, false))
}

// Hosts of TikTok's video files: the only ones `media` fetches.
const MEDIA_HOST =
  /(^|\.)(tiktok\.com|tiktokcdn\.com|tiktokcdn-eu\.com|tiktokcdn-us\.com|tiktokv\.com|tiktokv\.eu|byteoversea\.com|ibytedtos\.com)$/

// A video file, with the visitor's cookies (the ones of the visit that gave its URL) and
// TikTok's referer, which its CDN requires. `range` is passed on for seeking.
export const media = async (url: string, range: string | null) => {
  if (!url.startsWith('https://') || !MEDIA_HOST.test(new URL(url).hostname)) throw new TikTokApiError('Unexpected media host')
  const jar = await visitorJar(false)
  // The timeout is for the answer to start: the file itself streams for as long as it takes.
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    return await fetch(url, { headers: { ...headers(cookieHeader(jar)), ...(range ? { range } : {}) }, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

type JsonAnswer = { statusCode?: number; status_code?: number; status_msg?: string }

// Whose cookies a JSON call goes with: the anonymous visitor's, or the connected account's.
type Who = 'visitor' | 'account'

const cookiesFor = async (who: Who, renew: boolean) => (who === 'account' ? sessionHeader('tiktok') : cookieHeader(await visitorJar(renew)))

const loadJson = async <T>(url: string, who: Who, renew: boolean): Promise<T> => {
  const response = await fetch(url, { headers: headers(await cookiesFor(who, renew)), signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
  if (who === 'account') updateSession('tiktok', response.headers.getSetCookie())
  const text = await response.text()
  let body: (T & JsonAnswer) | null = null
  try {
    body = JSON.parse(text)
  } catch {
    // Empty or not JSON: handled below.
  }
  // An empty answer or statusCode 100001: the visitor cookie is not accepted any more. With
  // the account, an empty answer is TikTok asking for its web's signatures.
  if (!body || body.statusCode === 100001) {
    if (who === 'visitor' && !renew) return loadJson(url, who, true)
    throw new TikTokApiError(`${new URL(url).pathname}: empty answer`, who === 'account' ? 'upstream' : 'rate_limited')
  }
  if (!response.ok) throw new TikTokApiError(`${new URL(url).pathname}: HTTP ${response.status}`)
  return body
}

type JsonOptions = {
  // Not cached, for lists that bring other items on every call (explore).
  fresh?: boolean
  // Only the app id, not the web's other parameters: some endpoints (comments) want their
  // signatures as soon as those are sent, and answer without them otherwise.
  bare?: boolean
  who?: Who
}

// GET of a JSON endpoint with the web's plain parameters plus `params`.
export const getJson = <T>(base: string, path: string, params: Record<string, string | number>, options: JsonOptions = {}) => {
  const { fresh = false, bare = false, who = 'visitor' } = options
  const query = new URLSearchParams({
    ...(bare ? { aid: WEB_PARAMS.aid } : WEB_PARAMS),
    ...Object.fromEntries(Object.entries(params).map(([key, value]) => [key, String(value)])),
  })
  const url = `${base}${path}?${query.toString()}`
  return fresh
    ? loadJson<T>(url, who, false)
    : cache.get(`${who === 'account' ? `account ${requestUser()}` : who} json ${url}`, () => loadJson<T>(url, who, false))
}
