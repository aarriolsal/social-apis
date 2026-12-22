import { useCallback, useEffect, useSyncExternalStore } from 'react'

// What the user follows («Seguidos», stored as 'favorites') or visited («Historial»), per
// network, kept in localStorage.

export type LibraryItem = {
  kind: 'profile' | 'post' | 'tag' | 'search' | 'place' | 'community'
  // Identifies the item within its network and kind: username, post code, tag, query, place or community id.
  key: string
  label: string
  sublabel?: string
  image?: string | null
  path: string
  at: number
}

type Collection = 'favorites' | 'history'

const HISTORY_LIMIT = 300
const CHANGE_EVENT = 'social-apis:library'

const storageKey = (network: string, collection: Collection) => `social-apis:${network}:${collection}`

// Parsed lists by storage key, so useSyncExternalStore gets a stable snapshot.
const snapshots = new Map<string, { raw: string | null; items: LibraryItem[] }>()

const read = (key: string): LibraryItem[] => {
  const raw = localStorage.getItem(key)
  const cached = snapshots.get(key)
  if (cached && cached.raw === raw) return cached.items

  let items: LibraryItem[] = []
  try {
    const parsed = raw ? JSON.parse(raw) : []
    if (Array.isArray(parsed)) items = parsed
  } catch {
    // Corrupted value: start over.
  }
  snapshots.set(key, { raw, items })
  return items
}

const write = (key: string, items: LibraryItem[]) => {
  localStorage.setItem(key, JSON.stringify(items))
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

const subscribe = (onChange: () => void) => {
  // `storage` covers other tabs; CHANGE_EVENT this one.
  window.addEventListener('storage', onChange)
  window.addEventListener(CHANGE_EVENT, onChange)
  return () => {
    window.removeEventListener('storage', onChange)
    window.removeEventListener(CHANGE_EVENT, onChange)
  }
}

const sameItem = (a: Pick<LibraryItem, 'kind' | 'key'>, b: Pick<LibraryItem, 'kind' | 'key'>) =>
  a.kind === b.kind && a.key.toLowerCase() === b.key.toLowerCase()

const useCollection = (network: string, collection: Collection) => {
  const key = storageKey(network, collection)
  return useSyncExternalStore(
    subscribe,
    () => read(key),
    () => [],
  )
}

export const recordVisit = (network: string, item: Omit<LibraryItem, 'at'>) => {
  const key = storageKey(network, 'history')
  const rest = read(key).filter((existing) => !sameItem(existing, item))
  write(key, [{ ...item, at: Date.now() }, ...rest].slice(0, HISTORY_LIMIT))
}

export const removeVisit = (network: string, item: LibraryItem) => {
  const key = storageKey(network, 'history')
  write(
    key,
    read(key).filter((existing) => !sameItem(existing, item)),
  )
}

export const removeFollow = (network: string, item: LibraryItem) => {
  const key = storageKey(network, 'favorites')
  write(
    key,
    read(key).filter((existing) => !sameItem(existing, item)),
  )
}

export const clearHistory = (networks: string[]) => {
  for (const network of networks) write(storageKey(network, 'history'), [])
}

export const useFollowing = (network: string) => {
  const items = useCollection(network, 'favorites')

  const isFollowing = useCallback((item: Pick<LibraryItem, 'kind' | 'key'>) => items.some((existing) => sameItem(existing, item)), [items])

  const toggle = useCallback(
    (item: Omit<LibraryItem, 'at'>) => {
      const key = storageKey(network, 'favorites')
      const current = read(key)
      write(
        key,
        current.some((existing) => sameItem(existing, item))
          ? current.filter((existing) => !sameItem(existing, item))
          : [...current, { ...item, at: Date.now() }],
      )
    },
    [network],
  )

  return { items, isFollowing, toggle }
}

// Adds the page being viewed to the history once its data is known (pass null until then).
export const useRecordVisit = (network: string, item: Omit<LibraryItem, 'at'> | null) => {
  // Serialized so a new object with the same content does not record again.
  const serialized = item ? JSON.stringify(item) : null
  useEffect(() => {
    if (serialized) recordVisit(network, JSON.parse(serialized))
  }, [network, serialized])
}

export type NetworkLibraryItem = LibraryItem & { network: string }

// Combined lists by "<collection>:<networks>", so the snapshot stays stable while nothing changes.
const combined = new Map<string, { parts: LibraryItem[][]; items: NetworkLibraryItem[] }>()

const readAll = (networks: string[], collection: Collection): NetworkLibraryItem[] => {
  const key = `${collection}:${networks.join(',')}`
  const parts = networks.map((network) => read(storageKey(network, collection)))
  const cached = combined.get(key)
  if (cached && cached.parts.every((part, index) => part === parts[index])) return cached.items
  const items = networks.flatMap((network, index) => parts[index].map((item) => ({ ...item, network }))).sort((a, b) => b.at - a.at)
  combined.set(key, { parts, items })
  return items
}

// Favorites or history of every network in `networks`, newest first, each with its network.
export const useAllLibrary = (networks: string[], collection: Collection) =>
  useSyncExternalStore(
    subscribe,
    () => readAll(networks, collection),
    () => [],
  )
