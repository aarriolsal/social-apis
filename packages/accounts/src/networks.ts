import type { AccountNetworkId } from './api-types'

// What a check of the session says: still logged in (and as whom, if the network says it),
// logged out, or no answer (the network failed: nothing is concluded).
export type SessionCheck = { ok: true; username: string | null } | { ok: false } | null

export type AccountNetworkConfig = {
  name: string
  // Site whose cookies hold the session.
  domain: string
  // All present = logged in.
  sessionCookies: string[]
  // Cookie with the account's numeric id.
  userIdCookie: { name: string; parse?: (value: string) => string | null }
  // Asks the network, with the session's cookies, whether it is still logged in. Plain HTTP,
  // as its own web does: no browser (see CLAUDE.md).
  check: (cookies: Record<string, string>) => Promise<SessionCheck>
}

const USER_AGENT = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36'

export const cookieHeader = (cookies: Record<string, string>) =>
  Object.entries(cookies)
    .map(([name, value]) => `${name}=${value}`)
    .join('; ')

// A request with the session; a network failure is «no answer».
const ask = async (url: string, cookies: Record<string, string>, headers: Record<string, string> = {}) => {
  try {
    return await fetch(url, {
      headers: { 'user-agent': USER_AGENT, cookie: cookieHeader(cookies), ...headers },
      redirect: 'manual',
      signal: AbortSignal.timeout(15_000),
    })
  } catch {
    return null
  }
}

// The web's public bearer (the same for every visitor of x.com, not a secret).
const X_WEB_BEARER = 'AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs=1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA'

export const ACCOUNT_NETWORKS = {
  x: {
    name: 'X / Twitter',
    domain: 'x.com',
    sessionCookies: ['auth_token', 'ct0'],
    userIdCookie: { name: 'twid', parse: (value) => decodeURIComponent(value).replace(/^u=/, '') },
    // The accounts of this session, as the web's account switcher asks them: 401 when the
    // session is gone, and the @name of the account.
    check: async (cookies) => {
      const response = await ask('https://api.x.com/1.1/account/multi/list.json', cookies, {
        authorization: `Bearer ${X_WEB_BEARER}`,
        'x-csrf-token': cookies.ct0 ?? '',
        'x-twitter-auth-type': 'OAuth2Session',
        'x-twitter-active-user': 'yes',
      })
      if (!response) return null
      if (response.status === 401 || response.status === 403) return { ok: false }
      if (!response.ok) return null
      const body = (await response.json().catch(() => null)) as { users?: { user_id?: string; screen_name?: string }[] } | null
      const id = decodeURIComponent(cookies.twid ?? '').replace(/^u=/, '')
      const user = body?.users?.find((one) => one.user_id === id) ?? body?.users?.[0]
      return { ok: true, username: user?.screen_name ?? null }
    },
  },
  instagram: {
    name: 'Instagram',
    domain: 'instagram.com',
    sessionCookies: ['sessionid'],
    userIdCookie: { name: 'ds_user_id' },
    check: async (cookies) => {
      const response = await ask('https://www.instagram.com/api/v1/accounts/current_user/?edit=true', cookies, {
        'x-ig-app-id': '936619743392459',
      })
      if (!response) return null
      if (response.status >= 300 && response.status < 500) return { ok: false }
      if (!response.ok) return null
      const body = (await response.json().catch(() => null)) as { user?: { username?: string } } | null
      return body?.user ? { ok: true, username: body.user.username ?? null } : { ok: false }
    },
  },
  threads: {
    name: 'Threads',
    domain: 'threads.com',
    sessionCookies: ['sessionid'],
    userIdCookie: { name: 'ds_user_id' },
    // A page that needs a session sends a visitor to the login.
    check: async (cookies) => {
      const response = await ask('https://www.threads.com/activity', cookies)
      if (!response) return null
      if (response.status >= 300 && response.status < 400)
        return /\/login/.test(response.headers.get('location') ?? '') ? { ok: false } : null
      return response.ok ? { ok: true, username: null } : null
    },
  },
  tiktok: {
    name: 'TikTok',
    domain: 'tiktok.com',
    sessionCookies: ['sessionid'],
    // "<user id>:<session>": only the numeric id is kept, never the session part.
    userIdCookie: { name: 'multi_sids', parse: (value) => decodeURIComponent(value).match(/^(\d{5,25}):/)?.[1] ?? null },
    // The logged-in account, as its web asks it.
    check: async (cookies) => {
      const response = await ask('https://www.tiktok.com/passport/web/account/info/?aid=1459', cookies)
      if (!response?.ok) return null
      const body = (await response.json().catch(() => null)) as { data?: { username?: string; user_id_str?: string } } | null
      if (!body) return null
      return body.data?.user_id_str ? { ok: true, username: body.data.username ?? null } : { ok: false }
    },
  },
} satisfies Record<AccountNetworkId, AccountNetworkConfig>

export type AccountNetwork = keyof typeof ACCOUNT_NETWORKS

export const isAccountNetwork = (value: string): value is AccountNetwork => value in ACCOUNT_NETWORKS
