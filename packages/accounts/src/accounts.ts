// Accounts the app uses for what needs a login. The user logs in on the network's own web,
// in their own browser, and sends that session to the app: with the extension
// (apps/extension) or pasting its cookies. The app never sees a password and never opens
// a browser (see CLAUDE.md): it makes the network's requests itself, with those cookies.
//
// The session (the cookies) is kept in one file per network in DATA_DIR, readable only by
// this user, and only the network's own service reads it. It is never logged, returned by
// the API or stored in the database.

import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { AccountStatus } from './api-types'
import { parsePastedCookies } from './cookies'
import { ACCOUNT_NETWORKS, cookieHeader, type AccountNetwork } from './networks'
import { DATA_DIR, privateDir } from './paths'

// Shared with the API server, which answers it the same way for every network.
import { AccountError } from '@social-apis/core/server'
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

const writeMeta = (network: AccountNetwork, meta: AccountMeta | null) => {
  // `null` (disconnected) is written too, so the old shared file no longer counts for it.
  writeFileSync(metaFile(network), JSON.stringify(meta, null, 2), { mode: 0o600 })
}

const updateMeta = (network: AccountNetwork, change: Partial<AccountMeta>) => {
  const current = readOne(network)
  if (current) writeMeta(network, { ...current, ...change })
}

// ---- The session: the network's cookies, by name ----

const sessionFile = (network: AccountNetwork) => join(privateDir(DATA_DIR), `session-${network}.json`)

const readSession = (network: AccountNetwork): Record<string, string> | null => {
  try {
    const cookies = JSON.parse(readFileSync(sessionFile(network), 'utf8')) as unknown
    return cookies && typeof cookies === 'object' ? (cookies as Record<string, string>) : null
  } catch {
    return null
  }
}

const writeSession = (network: AccountNetwork, cookies: Record<string, string>) =>
  writeFileSync(sessionFile(network), JSON.stringify(cookies), { mode: 0o600 })

const userIdOf = (network: AccountNetwork, cookies: Record<string, string>) => {
  const config = ACCOUNT_NETWORKS[network]
  const raw = cookies[config.userIdCookie.name]
  if (!raw) return null
  return 'parse' in config.userIdCookie && config.userIdCookie.parse ? config.userIdCookie.parse(raw) : raw
}

// The account's cookies, to make a request with them. Throws when there is no account (or
// the network logged it out): the API answers 412 / 401 for it.
export const sessionOf = (network: AccountNetwork): Record<string, string> => {
  const meta = readOne(network)
  const cookies = meta ? readSession(network) : null
  if (!meta || !cookies) throw new AccountError(`Connect a ${ACCOUNT_NETWORKS[network].name} account first`, 'account_required')
  if (meta.status === 'expired')
    throw new AccountError(`${ACCOUNT_NETWORKS[network].name} logged this account out: connect it again`, 'session_expired')
  return cookies
}

// The `cookie` header of the account's session.
export const sessionHeader = (network: AccountNetwork) => cookieHeader(sessionOf(network))

// What the network set in an answer (`set-cookie`), as its web would keep it: X renews its
// CSRF token (ct0) like this. A cookie set to expire is removed.
export const updateSession = (network: AccountNetwork, setCookies: string[]) => {
  const cookies = readSession(network)
  if (!cookies || !setCookies.length) return
  let changed = false
  for (const line of setCookies) {
    const [pair, ...attributes] = line.split(';')
    const at = pair.indexOf('=')
    if (at <= 0) continue
    const name = pair.slice(0, at).trim()
    const value = pair.slice(at + 1).trim()
    const gone = attributes.some((attribute) => {
      const [key, raw = ''] = attribute.trim().split('=')
      if (key.toLowerCase() === 'max-age') return Number(raw) <= 0
      if (key.toLowerCase() === 'expires') return Date.parse(raw) < Date.now()
      return false
    })
    if (gone || !value) {
      if (name in cookies) {
        delete cookies[name]
        changed = true
      }
    } else if (cookies[name] !== value) {
      cookies[name] = value
      changed = true
    }
  }
  if (changed) writeSession(network, cookies)
}

// The network logged the account out: the user has to connect it again.
export const markExpired = (network: AccountNetwork) => updateMeta(network, { status: 'expired', checked_at: new Date().toISOString() })

// Asks the network whether the session still works, and refreshes the @name. No answer
// (the network failed) changes nothing.
export const checkAccount = async (network: AccountNetwork): Promise<boolean> => {
  const cookies = readSession(network)
  if (!readOne(network) || !cookies) return false
  const result = await ACCOUNT_NETWORKS[network].check(cookies)
  if (!result) return readOne(network)?.status === 'ok'
  if (!result.ok) {
    markExpired(network)
    return false
  }
  updateMeta(network, {
    status: 'ok',
    checked_at: new Date().toISOString(),
    user_id: userIdOf(network, cookies) ?? readOne(network)?.user_id ?? null,
    ...(result.username ? { username: result.username } : {}),
  })
  return true
}

// ---- Connecting with a session from the user's browser ----

export type ImportResult = { ok: true; account: AccountStatus } | { ok: false; reason: 'missing' | 'rejected'; missing?: string[] }

// Connects with the cookies of a session the user logged in themselves (sent by the
// extension or pasted): the network is asked whether they work, and they replace the
// session there was.
export const importSession = async (network: AccountNetwork, pasted: string): Promise<ImportResult> => {
  const config = ACCOUNT_NETWORKS[network]
  const parsed = parsePastedCookies(pasted, config.domain)
  const missing = config.sessionCookies.filter((name) => !parsed.some((cookie) => cookie.name === name))
  if (missing.length) return { ok: false, reason: 'missing', missing }
  const cookies = Object.fromEntries(parsed.map((cookie) => [cookie.name, cookie.value]))
  const result = await config.check(cookies)
  if (result && !result.ok) return { ok: false, reason: 'rejected' }
  writeSession(network, cookies)
  const now = new Date().toISOString()
  writeMeta(network, {
    user_id: userIdOf(network, cookies),
    username: result?.username ?? null,
    connected_at: now,
    checked_at: result ? now : null,
    status: 'ok',
  })
  return { ok: true, account: accountsStatus([network])[0] }
}

// Forgets the account and its session.
export const disconnectAccount = (network: AccountNetwork) => {
  rmSync(sessionFile(network), { force: true })
  writeMeta(network, null)
}

export const isConnected = (network: AccountNetwork) => readOne(network)?.status === 'ok' && existsSync(sessionFile(network))

// The accounts of `networks` (all by default).
export const accountsStatus = (networks = Object.keys(ACCOUNT_NETWORKS) as AccountNetwork[]): AccountStatus[] =>
  networks.map((network) => {
    const meta = existsSync(sessionFile(network)) ? readOne(network) : null
    return {
      network,
      name: ACCOUNT_NETWORKS[network].name,
      // Which cookies make its session and where they're from (to paste one).
      session_cookies: ACCOUNT_NETWORKS[network].sessionCookies,
      domain: ACCOUNT_NETWORKS[network].domain,
      connected: Boolean(meta),
      status: meta?.status ?? null,
      user_id: meta?.user_id ?? null,
      username: meta?.username ?? null,
      connected_at: meta?.connected_at ?? null,
      checked_at: meta?.checked_at ?? null,
    }
  })
