import { useEffect, useMemo, useState } from 'react'
import type { GalleryItem } from '../components/MediaGallery'
import type { NetworkLibraryItem } from './library'

// A comment under a post, whatever network it comes from.
export type FeedComment = {
  id: string
  author: { name: string; handle: string | null; avatar: string | null; verified: boolean }
  text: string
  created_at: string | null
  likes: number | null
}

// One post, video or reel in «Para ti», whatever network it comes from.
export type FeedEntry = {
  // Unique within its network.
  id: string
  network: string
  // Where it opens in this app.
  path: string
  author: { name: string; handle: string | null; avatar: string | null; verified: boolean }
  text: string
  // ISO date; null if the network didn't say (those go last).
  created_at: string | null
  // Its photos and videos, to see in full.
  media: GalleryItem[]
  // When the network gave only a cover (Instagram profile grids): loads the full media.
  loadMedia?: (signal: AbortSignal) => Promise<GalleryItem[]>
  cover: string | null
  likes: number | null
  replies: number | null
  views: number | null
  // Its comments, loaded only when asked for.
  loadComments?: (signal: AbortSignal) => Promise<FeedComment[]>
}

// What a followed item has published lately: a network's adapter for «Para ti».
export type FeedLoader = (item: NetworkLibraryItem, signal: AbortSignal) => Promise<FeedEntry[]>

type ItemState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'done'; entries: FeedEntry[] }

export const itemKey = (item: Pick<NetworkLibraryItem, 'network' | 'kind' | 'key'>) => `${item.network}:${item.kind}:${item.key}`

// «Para ti»: what the followed items have published, newest first. Loads every item at
// once (the API caches; TikTok paces itself) and shows each as soon as it arrives. `kept`:
// what the database already had of each item ("network:kind:key"), shown until it does.
export const useFeed = (
  items: NetworkLibraryItem[],
  loaderOf: (network: string) => FeedLoader | undefined,
  reload = 0,
  kept: Record<string, FeedEntry[]> = {},
) => {
  const [states, setStates] = useState<Record<string, ItemState>>({})

  useEffect(() => {
    const controller = new AbortController()
    for (const item of items) {
      const loader = loaderOf(item.network)
      if (!loader) continue
      // Keyed by reload round too: a new round has no state yet, so it shows as loading.
      const key = `${reload}|${itemKey(item)}`
      if (states[key]?.status === 'done') continue
      loader(item, controller.signal)
        .then((entries) => setStates((current) => ({ ...current, [key]: { status: 'done', entries } })))
        .catch((error: unknown) => {
          if (controller.signal.aborted) return
          setStates((current) => ({
            ...current,
            [key]: { status: 'error', message: error instanceof Error ? error.message : String(error) },
          }))
        })
    }
    return () => controller.abort()
    // `states` is read only to skip finished items; reacting to it would reload in a loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, loaderOf, reload])

  return useMemo(() => {
    const keys = new Set(items.map(itemKey))
    const seen = new Set<string>()
    const entries: FeedEntry[] = []
    let loading = 0
    const failed: NetworkLibraryItem[] = []
    for (const item of items) {
      const state = states[`${reload}|${itemKey(item)}`]
      if (!state || state.status === 'loading') loading++
      else if (state.status === 'error') failed.push(item)
      // Live when it arrived; until then (or if it failed), what was kept.
      const shown = state?.status === 'done' ? state.entries : (kept[itemKey(item)] ?? [])
      for (const entry of shown) {
        const id = `${entry.network}:${entry.id}`
        if (!seen.has(id)) {
          seen.add(id)
          entries.push(entry)
        }
      }
    }
    entries.sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''))
    return { entries, loading, failed, total: keys.size }
  }, [items, states, reload, kept])
}
