// Logged-out calls to tiktok.com, as its web makes them for a visitor: pages whose HTML
// carries their data (__UNIVERSAL_DATA_FOR_REHYDRATION__) and the few JSON endpoints that
// answer without the web's signatures. Both need the anonymous visitor cookie (ttwid)
// TikTok sets on the first visit, nothing else.

import { REQUEST_TIMEOUT_MS, RESPONSE_CACHE_SIZE, RESPONSE_TTL_MS, TIKTOK_URL, USER_AGENT, VISITOR_TTL_MS, WEB_PARAMS } from './consts'

// rate_limited: TikTok answers empty to this server for a while. captcha: TikTok asks the
// server's browser to solve a captcha (it is never solved automatically).
export type TikTokErrorCode = 'rate_limited' | 'captcha' | 'upstream'

export class TikTokApiError extends Error {
  code: TikTokErrorCode
  // Seconds until trying again makes sense (captcha), if known.
  retryAfter: number | null
  constructor(message: string, code: TikTokErrorCode = 'upstream', retryAfter: number | null = null) {
    super(message)
    this.name = 'TikTokApiError'
    this.code = code
    this.retryAfter = retryAfter
  }
}

const headers = (cookie: string) => ({
  'user-agent': USER_AGENT,
  'accept-language': 'es-ES,es;q=0.9',
  referer: `${TIKTOK_URL}/`,
  cookie,
})

// The anonymous visitor's cookies: ttwid from the first visit, plus what later pages set
// (tt_chain_token, which video files need). Never logged or returned.
let visitor: { jar: Promise<Map<string, string>>; at: number } | null = null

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

const visitorJar = (renew: boolean) => {
  if (renew || !visitor || Date.now() - visitor.at > VISITOR_TTL_MS) {
    const entry = { jar: newVisitor(), at: Date.now() }
    visitor = entry
    entry.jar.catch(() => {
      if (visitor === entry) visitor = null
    })
  }
  return visitor!.jar
}

const cookieHeader = (jar: Map<string, string>) => [...jar].map(([name, value]) => `${name}=${value}`).join('; ')

const cache = new Map<string, { at: number; data: Promise<unknown> }>()

// Successful answers are kept for RESPONSE_TTL_MS: a page asks the same thing several times.
const cached = <T>(key: string, load: () => Promise<T>): Promise<T> => {
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < RESPONSE_TTL_MS) return hit.data as Promise<T>
  const data = load()
  cache.set(key, { at: Date.now(), data })
  data.catch(() => cache.delete(key))
  while (cache.size > RESPONSE_CACHE_SIZE) cache.delete(cache.keys().next().value!)
  return data
}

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
  const data = JSON.parse(match[1]) as { __DEFAULT_SCOPE__?: PageScope }
  return data.__DEFAULT_SCOPE__ ?? null
}

// The data the web embeds in a page (its __DEFAULT_SCOPE__), or null when the page does not
// exist. `fresh`: load it again (and refresh the cookies it sets).
export const page = (path: string, { fresh = false } = {}) => {
  if (fresh) cache.delete(`page ${path}`)
  return cached(`page ${path}`, () => loadPage(path, false))
}

// Hosts of TikTok's video files: the only ones `media` fetches.
const MEDIA_HOST = /(^|\.)(tiktok\.com|tiktokcdn\.com|tiktokcdn-eu\.com|tiktokcdn-us\.com|tiktokv\.com|tiktokv\.eu|byteoversea\.com|ibytedtos\.com)$/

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

const loadJson = async <T>(url: string, renew: boolean): Promise<T> => {
  const jar = await visitorJar(renew)
  const response = await fetch(url, { headers: headers(cookieHeader(jar)), signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
  const text = await response.text()
  let body: (T & JsonAnswer) | null = null
  try {
    body = JSON.parse(text)
  } catch {
    // Empty or not JSON: handled below.
  }
  // An empty answer or statusCode 100001: the visitor cookie is not accepted any more.
  if (!body || body.statusCode === 100001) {
    if (!renew) return loadJson(url, true)
    throw new TikTokApiError(`${new URL(url).pathname}: empty answer`, 'rate_limited')
  }
  if (!response.ok) throw new TikTokApiError(`${new URL(url).pathname}: HTTP ${response.status}`)
  return body
}

// GET of a JSON endpoint with the web's plain parameters plus `params`. `fresh`: not
// cached, for lists that bring other items on every call (explore).
export const getJson = <T>(base: string, path: string, params: Record<string, string | number>, { fresh = false } = {}) => {
  const query = new URLSearchParams({ ...WEB_PARAMS, ...Object.fromEntries(Object.entries(params).map(([key, value]) => [key, String(value)])) })
  const url = `${base}${path}?${query}`
  return fresh ? loadJson<T>(url, false) : cached(`json ${url}`, () => loadJson<T>(url, false))
}
