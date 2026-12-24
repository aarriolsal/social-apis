import { useEffect, useMemo, useState } from 'react'
import type { IconName } from '../components/Icons'
import type { GalleryItem } from '../components/MediaGallery'
import type { NetworkLibraryItem } from './library'

// A comment under a post, whatever network it comes from.
export type FeedComment = {
  id: string
  author: { name: string; handle: string | null; avatar: string | null; verified: boolean }
  text: string
  // An image in place of (or besides) the text: a GIF comment.
  image?: string | null
  created_at: string | null
  likes: number | null
}

export type FeedCount = { icon: IconName; label: string; value: number | null }

// What `loadDetail` completes of an entry.
export type FeedDetail = Partial<Pick<FeedEntry, 'media' | 'likes' | 'replies' | 'views' | 'created_at'>>

// One post, video or reel in «Siguiendo», whatever network it comes from.
// Some comments, and the next ones when the network has more to give.
export type CommentPage = { comments: FeedComment[]; next?: (signal: AbortSignal) => Promise<CommentPage> }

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
  // When the network gave only part of it (Instagram profile grids: a cover, no counts):
  // loads the rest from the post itself, once it comes near the screen.
  loadDetail?: (signal: AbortSignal) => Promise<FeedDetail>
  cover: string | null
  likes: number | null
  replies: number | null
  views: number | null
  // Other counts the network gives (reposts, quotes, shares, saves…), after the likes and comments.
  extra?: FeedCount[]
  // A page it shares (when it has no photos or videos of its own): its picture and title.
  link?: { url: string; title: string | null; domain: string | null; image: string | null } | null
  // The post it quotes, shown inside it.
  quoted?: FeedEntry | null
  // Who reposted it (its @name), when it is shown because they shared it.
  repostedBy?: string | null
  // The post it answers: who, and how to load it (shown above, as the networks do).
  replyTo?: { handle: string | null; load: (signal: AbortSignal) => Promise<FeedEntry | null> } | null
  // Its comments, loaded only when asked for (a page with the way to the next, if there are more).
  loadComments?: (signal: AbortSignal) => Promise<FeedComment[] | CommentPage>
}

// Posts of several networks by date, newest first (in place; without a date, last).
export const newestFirst = <T extends { created_at: string | null }>(entries: T[]) =>
  entries.sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''))

const entryKey = (entry: { network: string; id: string }) => `${entry.network}:${entry.id}`

// Posts that arrive page after page from several networks, by date without moving what is
// already shown: until `settled` (every first page in) all of them newest first; then each
// new arrival, newest first among itself, goes below. Networks don't give their posts in
// date order, so a later page may bring newer ones: sorting everything again would put them
// above, where the reader already is.
export const useGrowingByDate = <T extends { network: string; id: string; created_at: string | null }>(entries: T[], settled: boolean) => {
  const [order, setOrder] = useState<string[]>([])
  const byKey = new Map(entries.map((entry) => [entryKey(entry), entry]))
  const known = new Set(order)
  const fresh = entries.filter((entry) => !known.has(entryKey(entry)))
  const next = !settled
    ? newestFirst([...entries]).map(entryKey)
    : fresh.length
      ? [...order.filter((key) => byKey.has(key)), ...newestFirst(fresh).map(entryKey)]
      : order
  // Adjusting state while rendering (React re-renders at once, before painting).
  if (next.length !== order.length || next.some((key, index) => key !== order[index])) setOrder(next)
  return next.flatMap((key) => byKey.get(key) ?? [])
}

// What a followed item has published lately: a network's adapter for «Siguiendo».
export type FeedLoader = (item: NetworkLibraryItem, signal: AbortSignal) => Promise<FeedEntry[]>

type ItemState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'done'; entries: FeedEntry[] }

export const itemKey = (item: Pick<NetworkLibraryItem, 'network' | 'kind' | 'key'>) => `${item.network}:${item.kind}:${item.key}`

// «Siguiendo»: what the followed items have published, newest first. Loads every item at
// once (the API caches; TikTok paces itself) and shows each as soon as it arrives. `kept`:
// what the database already had of each item ("network:kind:key"), shown with it.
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
      // What arrived live (a network may give only a few: X logged out, 5 a profile), and
      // everything kept of it before, which adds up over time. Live first: it wins a repeat.
      const shown = [...(state?.status === 'done' ? state.entries : []), ...(kept[itemKey(item)] ?? [])]
      for (const entry of shown) {
        const id = `${entry.network}:${entry.id}`
        if (!seen.has(id)) {
          seen.add(id)
          entries.push(entry)
        }
      }
    }
    newestFirst(entries)
    return { entries, loading, failed, total: keys.size }
  }, [items, states, reload, kept])
}
