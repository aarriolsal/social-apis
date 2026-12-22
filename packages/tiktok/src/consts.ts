export const TIKTOK_URL = 'https://www.tiktok.com'
export const WEBCAST_URL = 'https://webcast.tiktok.com'

export const USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36'

// The web's own app id and the plain parameters it adds to every call. The signed ones
// (X-Bogus, X-Gnarly, msToken) are not sent: only the endpoints that do without them
// are called from here; the rest go through a logged-in Chrome (see ./account).
export const WEB_PARAMS = {
  aid: '1988',
  app_name: 'tiktok_web',
  app_language: 'es',
  browser_language: 'es-ES',
  browser_name: 'Mozilla',
  browser_platform: 'Linux x86_64',
  channel: 'tiktok_web',
  device_platform: 'web_pc',
  language: 'es',
  os: 'linux',
  region: 'ES',
  tz_name: 'Europe/Madrid',
}

export const REQUEST_TIMEOUT_MS = 20_000
// The anonymous visitor cookie (ttwid) is renewed after this long, or when TikTok stops taking it.
export const VISITOR_TTL_MS = 6 * 60 * 60 * 1000
export const RESPONSE_TTL_MS = 2 * 60 * 1000
export const RESPONSE_CACHE_SIZE = 300
