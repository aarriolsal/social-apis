import { useSyncExternalStore } from 'react'
import { apiGet, apiSend, invalidate } from './api'

// What the followed items published since the user last saw each one (/api/library/unread),
// shared by every part of the page that shows it (the menu, the home tabs, «Siguiendo»).
// Read again every few minutes while something shows it, and after marking something seen.

export type Unread = {
  total: number
  items: { network: string; kind: string; key: string; posts: number; seen_at: string }[]
  // When the user last saw each followed item, by "network:kind:key" (key in lower case).
  seen: Record<string, string>
}

const PATH = '/api/library/unread'
const EVERY_MS = 3 * 60_000

let current: Unread | null = null
const listeners = new Set<() => void>()
let timer: ReturnType<typeof setInterval> | null = null

const load = async () => {
  try {
    invalidate(PATH)
    current = await apiGet<Unread>(PATH)
  } catch {
    // Without a database (or not answering): nothing is shown.
    current = null
  }
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  if (!timer) {
    void load()
    timer = setInterval(() => void load(), EVERY_MS)
  }
  return () => {
    listeners.delete(listener)
    if (!listeners.size && timer) {
      clearInterval(timer)
      timer = null
    }
  }
}

export const itemKey = (network: string, kind: string, key: string) => `${network}:${kind}:${key.toLowerCase()}`

// The unread posts (null while unknown or without a database).
export const useUnread = () =>
  useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  )

// How many unread posts a followed item has.
export const unreadOf = (unread: Unread | null, network: string, kind: string, key: string) =>
  unread?.items.find((item) => itemKey(item.network, item.kind, item.key) === itemKey(network, kind, key))?.posts ?? 0

// The user saw what every followed item of these networks published («Siguiendo»).
export const markSeen = async (networks: string[]) => {
  if (!networks.length) return
  await apiSend('POST', `/api/library/seen?networks=${networks.map(encodeURIComponent).join(',')}`).catch(() => undefined)
  await load()
}

// Whether a post is newer than when the user last saw its author (a followed profile).
export const isUnseen = (
  seen: Unread['seen'] | null,
  entry: { network: string; created_at: string | null; author: { handle: string | null } },
) => {
  const handle = entry.author.handle
  const since = seen && handle ? seen[itemKey(entry.network, 'profile', handle)] : undefined
  return Boolean(since && entry.created_at && entry.created_at > since)
}

// After a visit to a followed item's page (the server marks it seen then): read again, if
// something shows it.
export const reloadUnread = () => {
  if (listeners.size) void load()
}
