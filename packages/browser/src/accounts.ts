// Accounts the app uses for what needs a login. The user logs in on the network's own
// login page: in a Chrome window opened on this computer, or (without a screen, as in
// Docker) in that page shown inside the web app (remote.ts). The password is never
// stored. The session stays in that Chrome profile, and later a headless Chrome on the
// same profile does the work.

import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { AccountStatus, ConnectState } from './api-types'
import { Page } from './cdp'
import { canOpenWindow, launchChrome, type Chrome } from './chrome'
import { ACCOUNT_NETWORKS, type AccountNetwork } from './networks'
import { DATA_DIR, privateDir, profilesDir } from './paths'
import { RemoteView } from './remote'

// Shared with the API server, which answers it the same way for every network.
import { AccountError } from '@social-apis/core/server'
import { parsePastedCookies } from './cookies'
export { AccountError, type AccountErrorCode } from '@social-apis/core/server'

// ---- Metadata (no secrets: ids, names and dates) ----

type AccountMeta = {
  user_id: string | null
  username: string | null
  connected_at: string
  checked_at: string | null
  status: 'ok' | 'expired'
}

// One file per network: each network's service (packages/<network>/src/server.ts) writes
// only its own, so two services never overwrite each other's.
const metaFile = (network: AccountNetwork) => join(privateDir(DATA_DIR), `account-${network}.json`)
// Before, all of them were in one file: still read, so connected accounts are kept.
const legacyFile = () => join(privateDir(DATA_DIR), 'accounts.json')

const readOne = (network: AccountNetwork): AccountMeta | null => {
  try {
    return JSON.parse(readFileSync(metaFile(network), 'utf8'))
  } catch {
    try {
      return JSON.parse(readFileSync(legacyFile(), 'utf8'))[network] ?? null
    } catch {
      return null
    }
  }
}

const readMeta = (): Partial<Record<AccountNetwork, AccountMeta>> =>
  Object.fromEntries(
    (Object.keys(ACCOUNT_NETWORKS) as AccountNetwork[]).flatMap((network) => {
      const meta = readOne(network)
      return meta ? [[network, meta]] : []
    }),
  )

const writeMeta = (network: AccountNetwork, meta: AccountMeta | null) => {
  // `null` (disconnected) is written too, so the old shared file no longer counts for it.
  writeFileSync(metaFile(network), JSON.stringify(meta, null, 2), { mode: 0o600 })
}

const updateMeta = (network: AccountNetwork, change: Partial<AccountMeta>) => {
  const current = readOne(network)
  if (current) writeMeta(network, { ...current, ...change })
}

// The accounts' profiles, plus 'visitor': an anonymous profile with no login (see withVisitor).
type ProfileKey = AccountNetwork | 'visitor'

const profileOf = (key: ProfileKey) => join(profilesDir(), key)

// ---- Headless browsers, one per account, reused while in use ----

const IDLE_CLOSE_MS = 3 * 60 * 1000

type Pooled = { chrome: Promise<Chrome>; idle: ReturnType<typeof setTimeout> | null; queue: Promise<unknown> }
const pool = new Map<ProfileKey, Pooled>()

// Tabs left open between tasks (see TaskOptions.tab), by "<profile>:<tab>". At most
// MAX_KEPT_TABS: opening another closes the one unused for longest.
const KEEP_TAB_MS = 5 * 60 * 1000
const MAX_KEPT_TABS = 4
const kept = new Map<string, { page: Page; timer: ReturnType<typeof setTimeout> }>()

const dropTab = (id: string) => {
  const tab = kept.get(id)
  if (!tab) return
  kept.delete(id)
  clearTimeout(tab.timer)
  void tab.page.close()
}

const keepTab = (id: string, page: Page) => {
  const previous = kept.get(id)
  if (previous) clearTimeout(previous.timer)
  kept.delete(id)
  kept.set(id, { page, timer: setTimeout(() => dropTab(id), KEEP_TAB_MS) })
  while (kept.size > MAX_KEPT_TABS) dropTab(kept.keys().next().value!)
}

const closePooled = async (network: ProfileKey) => {
  const pooled = pool.get(network)
  if (!pooled) return
  for (const id of [...kept.keys()]) if (id.startsWith(`${network}:`)) dropTab(id)
  pool.delete(network)
  if (pooled.idle) clearTimeout(pooled.idle)
  await pooled.queue.catch(() => {})
  await (await pooled.chrome.catch(() => null))?.close()
}

const pooledChrome = (network: ProfileKey) => {
  let pooled = pool.get(network)
  if (!pooled) {
    const chrome = launchChrome({ profileDir: profileOf(network), headless: true })
    pooled = { chrome, idle: null, queue: Promise.resolve() }
    pool.set(network, pooled)
    // Both outcomes handled in one place: a `.then` without its own handler would leave a
    // rejected promise nobody awaits when Chrome can't start, and that ends the process.
    chrome.then(
      (instance) => instance.process.once('exit', () => pool.get(network)?.chrome === chrome && pool.delete(network)),
      () => pool.delete(network),
    )
  }
  return pooled
}

// ---- Connecting: the login window ----

const CONNECT_TIMEOUT_MS = 10 * 60 * 1000
const connecting = new Map<AccountNetwork, ConnectState>()
// The login page shown in the web, while connecting without a window.
const remoteViews = new Map<AccountNetwork, RemoteView>()

export const remoteViewOf = (network: AccountNetwork) => remoteViews.get(network) ?? null

const userIdOf = (network: AccountNetwork, cookies: { name: string; value: string }[]) => {
  const config = ACCOUNT_NETWORKS[network]
  const raw = cookies.find((cookie) => cookie.name === config.userIdCookie.name)?.value
  if (!raw) return null
  return 'parse' in config.userIdCookie && config.userIdCookie.parse ? config.userIdCookie.parse(raw) : raw
}

// Opens the login window; resolves when it is open. The rest happens in the background:
// when the session cookies appear the window closes and the account is saved.
export const startConnect = async (network: AccountNetwork) => {
  if (connecting.get(network)?.status === 'waiting') throw new AccountError('A login window is already open', 'busy')
  // The profile can only be open in one Chrome.
  await closePooled(network)

  const config = ACCOUNT_NETWORKS[network]
  const remote = !canOpenWindow()
  const state: ConnectState = { status: 'waiting', view: remote ? 'remote' : 'window', started_at: new Date().toISOString() }
  connecting.set(network, state)
  const failed = (error: Error) => {
    connecting.set(network, { ...state, status: 'error', message: error.message })
    throw error
  }
  const chrome = await launchChrome({
    profileDir: profileOf(network),
    headless: remote,
    url: remote ? 'about:blank' : config.loginUrl,
  }).catch(failed)
  if (remote) {
    try {
      const page = await Page.open(chrome.cdp)
      remoteViews.set(network, await RemoteView.start(chrome.cdp, page, config))
      await page.send('Page.navigate', { url: config.loginUrl })
    } catch (error) {
      await chrome.close()
      failed(error as Error)
    }
  }

  const finish = (status: ConnectState['status'], message?: string) => {
    remoteViews.get(network)?.end()
    remoteViews.delete(network)
    if (connecting.get(network) === state) connecting.set(network, { ...state, status, message })
  }

  void (async () => {
    const deadline = Date.now() + CONNECT_TIMEOUT_MS
    try {
      while (Date.now() < deadline) {
        await Promise.race([chrome.cdp.closed, Bun.sleep(2000)])
        if (!chrome.cdp.isOpen) return finish('cancelled', 'The window was closed before logging in')
        if (connecting.get(network) !== state) {
          remoteViews.get(network)?.end()
          remoteViews.delete(network)
          return chrome.close()
        }
        const { cookies } = await chrome.cdp.send<{ cookies: { name: string; value: string; domain: string }[] }>('Storage.getCookies')
        const site = cookies.filter((cookie) => cookie.domain.replace(/^\./, '').endsWith(config.domain))
        if (config.sessionCookies.every((name) => site.some((cookie) => cookie.name === name && cookie.value))) {
          // A moment for the site to set the rest of its cookies, then save to disk.
          await Bun.sleep(4000)
          finish('connected')
          await chrome.close()
          writeMeta(network, {
            user_id: userIdOf(network, site),
            username: null,
            connected_at: new Date().toISOString(),
            checked_at: null,
            status: 'ok',
          })
          // Confirms it works without the window, and finds the @name.
          void checkAccount(network).catch(() => {})
          return
        }
      }
      await chrome.close()
      finish('timeout', 'No login after 10 minutes')
    } catch (error) {
      await chrome.close().catch(() => {})
      finish('error', error instanceof Error ? error.message : String(error))
    }
  })()
}

export const cancelConnect = (network: AccountNetwork) => {
  const state = connecting.get(network)
  if (state?.status === 'waiting') connecting.set(network, { ...state, status: 'cancelled', message: 'Cancelled' })
  remoteViews.get(network)?.end()
  remoteViews.delete(network)
}

// ---- Using an account ----

// Runs `work` in a tab of the profile's headless Chrome, one task at a time per profile.
export type TaskOptions = {
  // Keeps the tab open for KEEP_TAB_MS after the task: the next task with the same `tab`
  // gets it back as it was left (e.g. to scroll a list further), with `reused` true.
  // A task that fails closes it.
  tab?: string
}

export type Task<T> = (page: Page, reused: boolean) => Promise<T>

const runPooled = <T>(key: ProfileKey, work: Task<T>, { tab }: TaskOptions = {}): Promise<T> => {
  const pooled = pooledChrome(key)
  const run = pooled.queue
    .catch(() => {})
    .then(async () => {
      if (pooled.idle) clearTimeout(pooled.idle)
      const chrome = await pooled.chrome
      const id = tab ? `${key}:${tab}` : null
      const reusable = id ? kept.get(id) : undefined
      if (reusable) clearTimeout(reusable.timer)
      const page = reusable?.page ?? (await Page.open(chrome.cdp))
      let failed = true
      try {
        const result = await work(page, Boolean(reusable))
        failed = false
        return result
      } finally {
        if (id && !failed) keepTab(id, page)
        else if (id) {
          kept.delete(id)
          await page.close()
        } else await page.close()
        // Kept tabs keep the browser open while they last.
        const keeping = [...kept.keys()].some((keptId) => keptId.startsWith(`${key}:`))
        pooled.idle = setTimeout(() => void closePooled(key), keeping ? KEEP_TAB_MS : IDLE_CLOSE_MS)
      }
    })
  pooled.queue = run
  return run
}

// Runs `work` in an anonymous headless Chrome (its own profile, never logged in): for
// public pages whose data the site's own scripts have to request, signed by them.
export const withVisitor = <T>(work: Task<T>, options?: TaskOptions): Promise<T> => runPooled('visitor', work, options)

// Runs `work` in a tab of the account's headless Chrome, one task at a time per account.
export const withAccount = async <T>(network: AccountNetwork, work: Task<T>, options?: TaskOptions): Promise<T> => {
  const meta = readOne(network)
  if (!meta || !existsSync(profileOf(network))) {
    throw new AccountError(`Connect a ${ACCOUNT_NETWORKS[network].name} account first`, 'account_required')
  }
  if (connecting.get(network)?.status === 'waiting') throw new AccountError('The login window is still open', 'busy')

  return runPooled(network, work, options)
}

// The network logged the account out: the user has to connect it again.
export const markExpired = (network: AccountNetwork) => updateMeta(network, { status: 'expired', checked_at: new Date().toISOString() })

// Opens a page that needs a session: confirms it still works and refreshes the @name.
export const checkAccount = (network: AccountNetwork) =>
  withAccount(network, async (page) => {
    const config: (typeof ACCOUNT_NETWORKS)[AccountNetwork] = ACCOUNT_NETWORKS[network]
    await page.goto(config.checkUrl)
    await Bun.sleep(3000)
    const url = await page.url()
    const cookies = await page.cookies(config.domain)
    const loggedIn = !config.loggedOut.test(url) && config.sessionCookies.every((name) => cookies.some((cookie) => cookie.name === name))
    if (!loggedIn) {
      markExpired(network)
      return false
    }
    const username = 'username' in config && config.username ? await config.username(page).catch(() => null) : null
    updateMeta(network, {
      status: 'ok',
      checked_at: new Date().toISOString(),
      user_id: userIdOf(network, cookies) ?? readOne(network)?.user_id ?? null,
      ...(username ? { username } : {}),
    })
    return true
  })

// ---- Connecting with a pasted session ----

export type ImportResult = { ok: true; account: AccountStatus } | { ok: false; reason: 'missing' | 'rejected'; missing?: string[] }

// Connects with the cookies of a session the user copied from their own browser (where
// they logged in themselves): they go into the account's Chrome profile, as if it had
// logged in, and a page that needs a session confirms them. Replaces the session there was.
// The cookies are never logged, returned or kept anywhere but that profile.
export const importSession = async (network: AccountNetwork, pasted: string): Promise<ImportResult> => {
  const config = ACCOUNT_NETWORKS[network]
  const cookies = parsePastedCookies(pasted, config.domain)
  const missing = config.sessionCookies.filter((name) => !cookies.some((cookie) => cookie.name === name))
  if (missing.length) return { ok: false, reason: 'missing', missing }
  if (connecting.get(network)?.status === 'waiting') throw new AccountError('A login window is open', 'busy')

  // A clean profile: nothing of an older session mixes with this one.
  await disconnectAccount(network)
  const chrome = await launchChrome({ profileDir: profileOf(network), headless: true })
  try {
    await chrome.cdp.send('Storage.setCookies', {
      cookies: cookies.map((cookie) => ({
        name: cookie.name,
        value: cookie.value,
        domain: `.${cookie.domain}`,
        path: cookie.path,
        secure: cookie.secure,
        httpOnly: cookie.httpOnly,
        ...(cookie.sameSite ? { sameSite: cookie.sameSite } : {}),
        expires: cookie.expires,
      })),
    })
  } finally {
    // Closing writes them to disk.
    await chrome.close()
  }
  writeMeta(network, {
    user_id: userIdOf(network, cookies),
    username: null,
    connected_at: new Date().toISOString(),
    checked_at: null,
    status: 'ok',
  })
  if (!(await checkAccount(network).catch(() => false))) {
    await disconnectAccount(network)
    return { ok: false, reason: 'rejected' }
  }
  return { ok: true, account: accountsStatus([network])[0] }
}

// Forgets the account: closes its browser and deletes its profile (and so the session).
export const disconnectAccount = async (network: AccountNetwork) => {
  cancelConnect(network)
  await closePooled(network)
  rmSync(profileOf(network), { recursive: true, force: true })
  writeMeta(network, null)
}

export const isConnected = (network: AccountNetwork) => readOne(network)?.status === 'ok'

// The accounts of `networks` (all by default).
export const accountsStatus = (networks = Object.keys(ACCOUNT_NETWORKS) as AccountNetwork[]): AccountStatus[] => {
  const meta = readMeta()
  return networks.map((network) => ({
    network,
    name: ACCOUNT_NETWORKS[network].name,
    // Which cookies make its session and where they're from (to paste one).
    session_cookies: ACCOUNT_NETWORKS[network].sessionCookies,
    domain: ACCOUNT_NETWORKS[network].domain,
    connected: Boolean(meta[network]),
    status: meta[network]?.status ?? null,
    user_id: meta[network]?.user_id ?? null,
    username: meta[network]?.username ?? null,
    connected_at: meta[network]?.connected_at ?? null,
    checked_at: meta[network]?.checked_at ?? null,
    connect: connecting.get(network) ?? null,
  }))
}

// Closes every browser (on shutdown).
export const closeAllBrowsers = () => Promise.all([...pool.keys()].map(closePooled))
