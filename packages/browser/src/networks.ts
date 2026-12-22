import type { AccountNetworkId } from './api-types'
import type { Page } from './cdp'

export type AccountNetworkConfig = {
  name: string
  // Login page opened in the window.
  loginUrl: string
  // Where the login shown in the web may go (with subdomains): the network's own sites
  // only on the login's paths (so "Terms", "Help"… do nothing), its "Continue with…"
  // providers on any path. Links elsewhere do nothing.
  loginHosts: LoginHost[]
  // Site whose cookies hold the session.
  domain: string
  // All present = logged in.
  sessionCookies: string[]
  // Cookie with the account's numeric id.
  userIdCookie: { name: string; parse?: (value: string) => string | null }
  // A page that needs a session: where it redirects to when the session is gone.
  checkUrl: string
  loggedOut: RegExp
  // The @name of the logged-in account, best effort.
  username?: (page: Page) => Promise<string | null>
}

export type LoginHost = string | { host: string; paths: RegExp }

// "Continue with Google / Apple": their login runs on these, on any path.
const PROVIDERS: LoginHost[] = ['accounts.google.com', 'accounts.youtube.com', 'appleid.apple.com', 'idmsa.apple.com']
const INSTAGRAM_LOGIN_PATHS = /^\/(?:$|accounts\/|challenge\/|auth_platform\/|api\/|oauth\/)/
// "Log in with Facebook" (Instagram, Threads).
const META_LOGIN: LoginHost[] = [
  { host: 'facebook.com', paths: /^\/(?:$|login|dialog\/|v\d+(?:\.\d+)?\/dialog\/|checkpoint\/|two_step_verification\/|auth_platform\/)/ },
]

export const ACCOUNT_NETWORKS = {
  x: {
    name: 'X / Twitter',
    loginUrl: 'https://x.com/i/flow/login',
    loginHosts: [
      { host: 'x.com', paths: /^\/(?:$|i\/(?:flow|jf|sso|oauth)|home|account\/|login|logout)/ },
      { host: 'twitter.com', paths: /^\/(?:$|i\/(?:flow|jf|sso|oauth)|home|account\/|login|logout)/ },
      ...PROVIDERS,
    ],
    domain: 'x.com',
    sessionCookies: ['auth_token', 'ct0'],
    userIdCookie: { name: 'twid', parse: (value) => decodeURIComponent(value).replace(/^u=/, '') },
    checkUrl: 'https://x.com/home',
    loggedOut: /\/i\/flow\/login|\/i\/jf\/onboarding|x\.com\/?$/,
    // The profile link of the logged-in account, in the side menu.
    username: (page) =>
      page.evaluate<string | null>(
        `(() => { const link = document.querySelector('a[data-testid="AppTabBar_Profile_Link"], a[aria-label="Profile"], a[aria-label="Perfil"]'); return link ? new URL(link.href).pathname.split('/')[1] || null : null })()`,
      ),
  },
  instagram: {
    name: 'Instagram',
    loginUrl: 'https://www.instagram.com/accounts/login/',
    loginHosts: [{ host: 'instagram.com', paths: INSTAGRAM_LOGIN_PATHS }, ...META_LOGIN],
    domain: 'instagram.com',
    sessionCookies: ['sessionid'],
    userIdCookie: { name: 'ds_user_id' },
    checkUrl: 'https://www.instagram.com/accounts/edit/',
    loggedOut: /accounts\/login|challenge/,
    username: (page) =>
      page.evaluate<string | null>(
        `fetch('/api/v1/accounts/current_user/?edit=true', { headers: { 'x-ig-app-id': '936619743392459' } }).then((r) => r.json()).then((d) => d.user?.username ?? null).catch(() => null)`,
      ),
  },
  threads: {
    name: 'Threads',
    loginUrl: 'https://www.threads.com/login',
    loginHosts: [
      { host: 'threads.com', paths: /^\/(?:$|login|accounts\/|challenge\/|api\/)/ },
      { host: 'threads.net', paths: /^\/(?:$|login|accounts\/|challenge\/|api\/)/ },
      { host: 'instagram.com', paths: INSTAGRAM_LOGIN_PATHS },
      ...META_LOGIN,
    ],
    domain: 'threads.com',
    sessionCookies: ['sessionid'],
    userIdCookie: { name: 'ds_user_id' },
    checkUrl: 'https://www.threads.com/activity',
    loggedOut: /\/login/,
  },
  tiktok: {
    name: 'TikTok',
    loginUrl: 'https://www.tiktok.com/login',
    // Login, its phone/email/QR steps and the home it lands on; "Continue with" Google,
    // Apple or Facebook.
    loginHosts: [{ host: 'tiktok.com', paths: /^\/(?:$|login|signup|passport\/|foryou|explore)/ }, ...PROVIDERS, ...META_LOGIN],
    domain: 'tiktok.com',
    sessionCookies: ['sessionid'],
    // "<user id>:<session>": only the numeric id is kept, never the session part.
    userIdCookie: { name: 'multi_sids', parse: (value) => decodeURIComponent(value).match(/^(\d{5,25}):/)?.[1] ?? null },
    checkUrl: 'https://www.tiktok.com/setting',
    loggedOut: /\/login/,
    // The logged-in user, from the data the web embeds in its pages.
    username: (page) =>
      page.evaluate<string | null>(
        `(() => { try { const scope = JSON.parse(document.getElementById('__UNIVERSAL_DATA_FOR_REHYDRATION__').textContent).__DEFAULT_SCOPE__; return scope['webapp.app-context']?.user?.uniqueId ?? null } catch { return null } })()`,
      ),
  },
} satisfies Record<AccountNetworkId, AccountNetworkConfig>

export type AccountNetwork = keyof typeof ACCOUNT_NETWORKS

export const isAccountNetwork = (value: string): value is AccountNetwork => value in ACCOUNT_NETWORKS
