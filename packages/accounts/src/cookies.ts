// A session pasted by the user, in the formats a browser gives it:
// - the `cookie` header of a request (DevTools → Network), `name=value; name2=value2`;
// - the JSON of cookie extensions (Cookie-Editor, EditThisCookie…): a list of cookies;
// - a cookies.txt file (Netscape format, tab-separated).
// Only the network's own cookies are kept. Values are never logged or returned.

export type PastedCookie = {
  name: string
  value: string
  // Without a dot: the network's site, or a subdomain of it.
  domain: string
  path: string
  secure: boolean
  httpOnly: boolean
  sameSite?: 'Strict' | 'Lax' | 'None'
  // Seconds since 1970; none = a session cookie (given a year here, so it's kept on disk).
  expires?: number
}

const NAME = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/
const YEAR = 365 * 24 * 60 * 60

const sameSiteOf = (value: unknown): PastedCookie['sameSite'] => {
  const text = typeof value === 'string' ? value.toLowerCase() : ''
  return text === 'strict' ? 'Strict' : text === 'lax' ? 'Lax' : text === 'none' || text === 'no_restriction' ? 'None' : undefined
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

const fromJson = (data: unknown, site: string): PastedCookie[] | null => {
  const list = Array.isArray(data) ? data : isRecord(data) && Array.isArray(data.cookies) ? data.cookies : null
  if (!list) return null
  return list.flatMap((item) => {
    if (!isRecord(item)) return []
    const cookie = item
    if (typeof cookie.name !== 'string' || typeof cookie.value !== 'string') return []
    const expires = Number(cookie.expirationDate ?? cookie.expires ?? cookie.expiry)
    return [
      {
        name: cookie.name,
        value: cookie.value,
        domain: typeof cookie.domain === 'string' && cookie.domain ? cookie.domain.replace(/^\./, '') : site,
        path: typeof cookie.path === 'string' && cookie.path ? cookie.path : '/',
        secure: cookie.secure !== false,
        httpOnly: Boolean(cookie.httpOnly),
        sameSite: sameSiteOf(cookie.sameSite),
        expires: Number.isFinite(expires) && expires > 0 ? Math.round(expires) : undefined,
      },
    ]
  })
}

const fromCookiesTxt = (text: string): PastedCookie[] =>
  text.split(/\r?\n/).flatMap((line) => {
    const httpOnly = line.startsWith('#HttpOnly_')
    const row = httpOnly ? line.slice('#HttpOnly_'.length) : line
    if (!row.trim() || row.startsWith('#')) return []
    const parts = row.split('\t')
    if (parts.length < 7) return []
    const [domain, , path, secure, expires, name, ...value] = parts
    const seconds = Number(expires)
    return [
      {
        name,
        value: value.join('\t').trim(),
        domain: domain.replace(/^\./, ''),
        path: path || '/',
        secure: secure.toUpperCase() === 'TRUE',
        httpOnly,
        expires: seconds > 0 ? seconds : undefined,
      },
    ]
  })

const fromHeader = (text: string, site: string): PastedCookie[] =>
  text
    .replace(/^\s*cookie\s*:\s*/i, '')
    .split(/;\s*/)
    .flatMap((pair) => {
      const at = pair.indexOf('=')
      if (at <= 0) return []
      const name = pair.slice(0, at).trim()
      const value = pair.slice(at + 1).trim()
      return NAME.test(name) ? [{ name, value, domain: site, path: '/', secure: true, httpOnly: false }] : []
    })

// The cookies of `site` (e.g. x.com) in what was pasted, whatever its format.
export const parsePastedCookies = (text: string, site: string, now = Date.now() / 1000): PastedCookie[] => {
  const trimmed = text.trim()
  let found: PastedCookie[] = []
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      found = fromJson(JSON.parse(trimmed), site) ?? []
    } catch {
      found = []
    }
  } else if (trimmed.includes('\t')) found = fromCookiesTxt(trimmed)
  else found = fromHeader(trimmed, site)

  const own = found.filter(
    (cookie) => (cookie.domain === site || cookie.domain.endsWith(`.${site}`)) && NAME.test(cookie.name) && cookie.value,
  )
  // The last one of a name wins (a header can repeat one), and expired ones go.
  const byName = new Map(
    own
      .filter((cookie) => !cookie.expires || cookie.expires > now)
      .map((cookie) => [`${cookie.domain}|${cookie.path}|${cookie.name}`, cookie]),
  )
  return [...byName.values()].map((cookie) => ({ ...cookie, expires: cookie.expires ?? Math.round(now + YEAR) }))
}
