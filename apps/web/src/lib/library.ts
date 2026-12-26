import { ownAnswer } from './api'
import { isOneOf } from '@social-apis/core'
import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { loadMe } from './me'
import { preferences } from './preferences'
import { reloadUnread } from './unread'

// What the user follows («Seguidos», stored as 'favorites') and visited («Historial»).
//
// With a database (the server says so in /api/me) they live there, per user, and this keeps
// a copy in memory: changes show at once and are sent to the server; the first time, what
// this browser had stored is imported. Without a database, they stay in this browser
// (localStorage), per network.

export type LibraryItem = {
  kind: 'profile' | 'post' | 'tag' | 'search' | 'place' | 'community'
  // Identifies the item within its network and kind: username, post code, tag, query, place or community id.
  key: string
  label: string
  sublabel?: string
  image?: string | null
  path: string
  // History: the network account(s) a search was made with (@name), if any was connected.
  account?: string | null
  at: number
}

// The «network» of what isn't of one network: the general search, over all of them.
export const ALL_NETWORKS = 'all'

export type NetworkLibraryItem = LibraryItem & { network: string }

const COLLECTIONS = ['favorites', 'history'] as const
type Collection = (typeof COLLECTIONS)[number]

const HISTORY_LIMIT = 300
const CHANGE_EVENT = 'social-apis:library'

const sameItem = (a: Pick<LibraryItem, 'kind' | 'key'>, b: Pick<LibraryItem, 'kind' | 'key'>) =>
  a.kind === b.kind && a.key.toLowerCase() === b.key.toLowerCase()

// ---------------------------------------------------------------- the store

type Mode = 'loading' | 'server' | 'local'

type State = {
  mode: Mode
  // Changes on every update: the cached lists below depend on it.
  version: number
  favorites: NetworkLibraryItem[]
  history: NetworkLibraryItem[]
}

// The last library the server gave, kept in this browser so pages show it at once (and the
// home page doesn't flicker) while the server answers again.
const CACHE_KEY = 'social-apis:library-cache'

const cached = (): Pick<State, 'favorites' | 'history'> => {
  try {
    const parsed = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null')
    if (Array.isArray(parsed?.favorites) && Array.isArray(parsed?.history)) return parsed
  } catch {
    // Corrupted: start empty.
  }
  return { favorites: [], history: [] }
}

let state: State = { mode: 'loading', version: 0, ...cached() }

const listeners = new Set<() => void>()
const notify = () => {
  for (const listener of listeners) listener()
}

const setState = (change: Partial<State>) => {
  state = { ...state, ...change, version: state.version + 1 }
  if (state.mode === 'server') {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ favorites: state.favorites, history: state.history }))
    } catch {
      // Full or private mode: it's only a copy.
    }
  }
  notify()
}

// ---------------------------------------------------------------- browser storage (no database)

const storageKey = (network: string, collection: Collection) => `social-apis:${network}:${collection}`
const STORED = /^social-apis:([a-z0-9-]+):(favorites|history)$/

const readStored = (key: string): LibraryItem[] => {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

// Everything this browser has stored, of every network.
const readAllStored = () => {
  const found: Record<Collection, NetworkLibraryItem[]> = { favorites: [], history: [] }
  for (let index = 0; index < localStorage.length; index++) {
    const match = localStorage.key(index)?.match(STORED)
    if (match && isOneOf(COLLECTIONS, match[2]))
      found[match[2]].push(...readStored(match[0]).map((item) => ({ ...item, network: match[1] })))
  }
  return found
}

const newestFirst = (items: NetworkLibraryItem[]) => [...items].sort((a, b) => b.at - a.at)

const loadLocal = () => {
  const stored = readAllStored()
  setState({ mode: 'local', favorites: newestFirst(stored.favorites), history: newestFirst(stored.history) })
}

const writeLocal = (network: string, collection: Collection, items: NetworkLibraryItem[]) => {
  const own = items.filter((item) => item.network === network).map(({ network: _network, ...item }) => item)
  localStorage.setItem(storageKey(network, collection), JSON.stringify(own))
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

// ---------------------------------------------------------------- server (database)

type ServerLibrary = { user: { id: string }; favorites: NetworkLibraryItem[]; history: NetworkLibraryItem[] }

const send = (method: 'PUT' | 'POST' | 'DELETE', path: string, body?: unknown) =>
  fetch(path, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).then((response) => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
  })

const fetchLibrary = async () => {
  const response = await fetch('/api/library')
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return ownAnswer<ServerLibrary>(await response.json())
}

// What this browser stored before the database, sent once per user (kept here as a copy).
const importStored = async (userId: string) => {
  const flag = `social-apis:imported:${userId}`
  if (localStorage.getItem(flag)) return false
  const stored = readAllStored()
  const any = stored.favorites.length > 0 || stored.history.length > 0
  if (any) await send('POST', '/api/library/import', stored)
  localStorage.setItem(flag, new Date().toISOString())
  return any
}

const loadServer = async () => {
  let library = await fetchLibrary()
  if (await importStored(library.user.id)) library = await fetchLibrary()
  setState({ mode: 'server', favorites: library.favorites, history: library.history })
}

// Reloads from the server (after a failed change, or coming back to the tab).
const refresh = () => {
  if (state.mode === 'server') void loadServer().catch(() => undefined)
}

let started = false
const start = () => {
  if (started) return
  started = true
  void loadMe()
    .then((me) => (me.database ? loadServer() : loadLocal()))
    .catch(loadLocal)
  // Another tab or device may have changed things.
  window.addEventListener('focus', refresh)
  window.addEventListener('storage', (event) => {
    if (state.mode === 'local' && event.key && STORED.test(event.key)) loadLocal()
  })
}

const subscribe = (onChange: () => void) => {
  start()
  listeners.add(onChange)
  return () => {
    listeners.delete(onChange)
  }
}

// ---------------------------------------------------------------- changes

const ref = (network: string, item: Pick<LibraryItem, 'kind' | 'key'>) =>
  `network=${encodeURIComponent(network)}&kind=${encodeURIComponent(item.kind)}&key=${encodeURIComponent(item.key)}`

// Applies a change here at once, then stores it (server or browser).
const change = (collection: Collection, network: string, items: NetworkLibraryItem[], request: () => Promise<void>) => {
  setState({ [collection]: items })
  if (state.mode === 'server') void request().catch(refresh)
  else if (state.mode === 'local') writeLocal(network, collection, items)
}

const without = (items: NetworkLibraryItem[], network: string, item: Pick<LibraryItem, 'kind' | 'key'>) =>
  items.filter((existing) => !(existing.network === network && sameItem(existing, item)))

export const recordVisit = (network: string, item: Omit<LibraryItem, 'at'>) => {
  // The user paused their history (Perfil → Ajustes).
  if (!preferences().history) return
  const visited = { ...item, network, at: Date.now() }
  const followed = state.favorites.some((existing) => existing.network === network && sameItem(existing, item))
  change('history', network, [visited, ...without(state.history, network, item)].slice(0, HISTORY_LIMIT), () =>
    // Visiting a followed item marks what it published as seen (on the server).
    send('POST', '/api/library/history', visited).then(() => {
      if (followed) reloadUnread()
    }),
  )
}

export const removeVisit = (network: string, item: LibraryItem) =>
  change('history', network, without(state.history, network, item), () => send('DELETE', `/api/library/history?${ref(network, item)}`))

export const removeFollow = (network: string, item: LibraryItem) =>
  change('favorites', network, without(state.favorites, network, item), () =>
    send('DELETE', `/api/library/favorites?${ref(network, item)}`),
  )

export const clearHistory = (networks: string[]) => {
  const rest = state.history.filter((item) => !networks.includes(item.network))
  setState({ history: rest })
  if (state.mode === 'server')
    void send('DELETE', `/api/library/history?networks=${networks.map(encodeURIComponent).join(',')}`).catch(refresh)
  else if (state.mode === 'local') for (const network of networks) writeLocal(network, 'history', rest)
}

// Everything: all the history, or everything followed (Perfil → Ajustes).
export const clearAllHistory = () => clearHistory([...new Set([ALL_NETWORKS, ...state.history.map((item) => item.network)])])

export const unfollowAll = () => {
  const networks = [...new Set(state.favorites.map((item) => item.network))]
  if (!networks.length) return
  setState({ favorites: [] })
  if (state.mode === 'server')
    void send('DELETE', `/api/library/favorites?networks=${networks.map(encodeURIComponent).join(',')}`).catch(refresh)
  else if (state.mode === 'local') for (const network of networks) writeLocal(network, 'favorites', [])
}

// What this user has, to take with them (Perfil → Ajustes → Exportar).
export const libraryExport = () => ({ favorites: state.favorites, history: state.history })

const toggleFollow = (network: string, item: Omit<LibraryItem, 'at'>) => {
  const following = state.favorites.some((existing) => existing.network === network && sameItem(existing, item))
  if (following) return removeFollow(network, { ...item, at: 0 })
  const followed = { ...item, network, at: Date.now() }
  change('favorites', network, [followed, ...state.favorites], () => send('PUT', '/api/library/favorites', followed))
}

// ---------------------------------------------------------------- hooks

// Lists by "<version>:<collection>:<networks>", so a snapshot stays the same object while
// nothing changes (useSyncExternalStore needs that).
const snapshots = new Map<string, NetworkLibraryItem[]>()

const select = (collection: Collection, networks: string[]) => {
  const key = `${state.version}:${collection}:${networks.join(',')}`
  let items = snapshots.get(key)
  if (!items) {
    if (snapshots.size > 50) snapshots.clear()
    items = state[collection].filter((item) => networks.includes(item.network))
    snapshots.set(key, items)
  }
  return items
}

const EMPTY: NetworkLibraryItem[] = []

// Favorites or history of every network in `networks`, newest first, each with its network.
export const useAllLibrary = (networks: string[], collection: Collection) =>
  useSyncExternalStore(
    subscribe,
    () => select(collection, networks),
    () => EMPTY,
  )

export const useFollowing = (network: string) => {
  const items = useAllLibrary([network], 'favorites')
  const isFollowing = useCallback((item: Pick<LibraryItem, 'kind' | 'key'>) => items.some((existing) => sameItem(existing, item)), [items])
  const toggle = useCallback((item: Omit<LibraryItem, 'at'>) => toggleFollow(network, item), [network])
  return { items, isFollowing, toggle }
}

// Whether what the user follows is in the server's database (else in this browser).
export const useInDatabase = () =>
  useSyncExternalStore(
    subscribe,
    () => state.mode === 'server',
    () => false,
  )

// Whether the library has loaded (from the server or this browser).
const useReady = () =>
  useSyncExternalStore(
    subscribe,
    () => state.mode !== 'loading',
    () => false,
  )

// Adds the page being viewed to the history once its data is known (pass null until then).
export const useRecordVisit = (network: string, item: Omit<LibraryItem, 'at'> | null) => {
  // Serialized so a new object with the same content does not record again.
  const serialized = item ? JSON.stringify(item) : null
  // After the library loads, so the visit isn't overwritten by it.
  const ready = useReady()
  useEffect(() => {
    if (serialized && ready) recordVisit(network, JSON.parse(serialized))
  }, [network, serialized, ready])
}
