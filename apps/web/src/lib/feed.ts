import { useEffect, useMemo, useState } from 'react'
import type { IconName } from './icons'
import type { NetworkLibraryItem } from './library'
import type { SubtitleTrack } from './media'
import { errorMessage } from './errors'

// A photo or video as the gallery shows it.
export type GalleryItem = {
  type: string
  url: string | null
  thumbnail_url: string | null
  width: number | null
  height: number | null
  // A video whose address is only asked for when it's played (a live stream linked from a
  // post: no request until then). `link`: where to see it if it can't play here.
  load?: () => Promise<string | null>
  link?: string
  // Its subtitles, asked for when it's played (some networks only say which there are then).
  subtitles?: () => Promise<SubtitleTrack[]>
}

// A comment under a post, whatever network it comes from.
export type FeedComment = {
  id: string
  author: { name: string; handle: string | null; avatar: string | null; verified: boolean }
  text: string
  // An image in place of (or besides) the text: a GIF comment.
  image?: string | null
  created_at: string | null
  likes: number | null
  // Its replies (only counted: the networks list them elsewhere).
  replies?: number | null
  // The post's author liked it (TikTok shows it).
  likedByAuthor?: boolean
  // Whom it answers, by name (Telegram's discussion groups).
  replyTo?: string | null
  // Emoji reactions instead of likes (Telegram).
  reactions?: FeedReaction[]
  media?: GalleryItem[]
  // Its author's page outside the app, when it has none here (people on Telegram).
  url?: string | null
  // Its replies, page by page, when the network gives them (each with whom it answers).
  loadReplies?: (signal: AbortSignal) => Promise<CommentPage>
}

export type FeedReaction = { emoji: string; count: number | null }

export type FeedCount = { icon: IconName; label: string; value: number | null }

// What `loadDetail` completes of an entry.
export type FeedDetail = Partial<Pick<FeedEntry, 'media' | 'likes' | 'replies' | 'views' | 'created_at'>>

// One post, video or reel in «Siguiendo», whatever network it comes from.
// Some comments, and the next ones when the network has more to give.
// `note`: why there are none, when the network says (a channel without comments).
export type CommentPage = {
  comments: FeedComment[]
  next?: (signal: AbortSignal) => Promise<CommentPage>
  note?: string
  total?: number | null
}
export type CommentLoader = (signal: AbortSignal) => Promise<FeedComment[] | CommentPage>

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
  // `to`: where it opens inside the app (a Telegram channel, an X article…).
  link?: { url: string; title: string | null; domain: string | null; image: string | null; to?: string | null } | null
  // The post it quotes, shown inside it.
  quoted?: FeedEntry | null
  // Who reposted it (its @name), when it is shown because they shared it.
  repostedBy?: string | null
  // The post it answers: its id, who, and how to load it (shown above, as the networks do).
  // `load` gives that post (whose own `replyTo` leads further up) or, when the network says it
  // at once, the whole conversation above, from the post that started it.
  replyTo?: { id?: string | null; handle: string | null; load: (signal: AbortSignal) => Promise<FeedEntry | FeedEntry[] | null> } | null
  // Its comments, loaded only when asked for (a page with the way to the next, if there are more).
  loadComments?: CommentLoader
  // Pinned by its author on top of their profile.
  pinned?: boolean
  // Forwarded from another channel or account (Telegram): its name and where it opens.
  forwardedFrom?: { name: string; path: string | null } | null
  // Edited after it was published.
  edited?: boolean
  // Emoji reactions, shown instead of the likes (Telegram).
  reactions?: FeedReaction[]
  // A poll, with how much each option got.
  poll?: { question: string; kind: string | null; options: { text: string; percent: number | null }[]; voters: number | null } | null
  // Files, voice notes, places… it carries (each opens on its network).
  attachments?: { icon: string; title: string; detail?: string | null; href: string; audio?: string | null }[]
  // Buttons with links under it (Telegram's).
  buttons?: { text: string; url: string }[]
  // What it is, when its media isn't loaded yet (grids bring only the cover): a video, several
  // photos and videos (carousel) or a photo slideshow (TikTok's photo posts).
  format?: 'video' | 'carousel' | 'photos' | null
  // How long its video lasts, in seconds.
  duration?: number | null
  // The conversation that goes on under it: the rest of its author's thread, or replies to it and
  // to each other (each with the `replyTo` it answers), shown in one level.
  thread?: FeedEntry[]
  // Something to know about it (only seen in the network's app…).
  notice?: string | null
  // Published after the user last saw its (followed) author.
  isNew?: boolean
  // When the app found that its network deleted it (kept posts of followed profiles).
  deletedAt?: string | null
}

// A post's replies with the conversations among them: a reply to another reply goes in the
// thread of the reply that began it (one level, not a staircase), and says whom it answers.
export const nestReplies = (entries: FeedEntry[]) => {
  const roots: FeedEntry[] = []
  const rootOf = new Map<string, FeedEntry & { thread: FeedEntry[] }>()
  for (const entry of entries) {
    const root = entry.replyTo?.id ? rootOf.get(entry.replyTo.id) : undefined
    if (root) {
      root.thread.push(entry)
      rootOf.set(entry.id, root)
      continue
    }
    const copy = { ...entry, thread: [...(entry.thread ?? [])] }
    roots.push(copy)
    for (const known of [copy, ...copy.thread]) rootOf.set(known.id, copy)
  }
  return roots
}

// Posts of several networks by date, newest first (in place; without a date, last).
export const newestFirst = <T extends { created_at: string | null }>(entries: T[]) =>
  entries.sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''))

// What a followed item has published: a page of it, newest first, and how to ask the next
// one (older posts) when the network pages. `extra`: shown with it but out of its order (a
// pinned post, reposts of older posts), so they don't count for where the page ends. A
// network's adapter for «Siguiendo».
export type FeedPage = { entries: FeedEntry[]; extra?: FeedEntry[]; next?: (signal: AbortSignal) => Promise<FeedPage> }
// A list of posts page after page (a profile's tab, more of an author…).
export type FeedSource = (signal: AbortSignal) => Promise<FeedPage>
export type FeedLoader = (item: NetworkLibraryItem, signal: AbortSignal) => Promise<FeedPage>

type ItemState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'done'; entries: FeedEntry[]; extra: FeedEntry[]; next?: FeedPage['next']; loadingMore?: boolean; moreError?: string }

export const itemKey = (item: Pick<NetworkLibraryItem, 'network' | 'kind' | 'key'>) => `${item.network}:${item.kind}:${item.key}`

const oldestDate = (entries: FeedEntry[]) =>
  entries.reduce<string | null>(
    (oldest, entry) => (entry.created_at && (!oldest || entry.created_at < oldest) ? entry.created_at : oldest),
    null,
  )

type States = Record<string, ItemState>

// An item's first page, kept as done or failed (unless the round was given up).
const loadFirstPage = ({
  item,
  key,
  loader,
  signal,
  setStates,
}: {
  item: NetworkLibraryItem
  key: string
  loader: FeedLoader
  signal: AbortSignal
  setStates: (change: (current: States) => States) => void
}) => {
  loader(item, signal)
    .then((page) =>
      setStates((current) => ({ ...current, [key]: { status: 'done', entries: page.entries, extra: page.extra ?? [], next: page.next } })),
    )
    .catch((error: unknown) => {
      if (signal.aborted) return
      setStates((current) => ({ ...current, [key]: { status: 'error', message: errorMessage(error) } }))
    })
}

// What arrived live of an item (a network may give only a few: X logged out, 5 a profile), and
// everything kept of it before, which adds up over time. Live first: it wins a repeat.
const shownOf = (state: ItemState | undefined, kept: FeedEntry[] = []) => [
  ...(state?.status === 'done' ? [...state.entries, ...state.extra] : []),
  ...kept,
]

// Every item's posts without repeats, and how the items are: loading, failed, with more pages
// (with the oldest post loaded of each).
const gather = ({ items, states, kept, keyOf }: FeedInput) => {
  const seen = new Set<string>()
  const all: FeedEntry[] = []
  const failed: NetworkLibraryItem[] = []
  const paging: { key: string; oldest: string | null }[] = []
  let loading = 0
  for (const item of items) {
    const state = states[keyOf(item)]
    if (!state || state.status === 'loading') loading++
    else if (state.status === 'error') failed.push(item)
    else if (state.next) paging.push({ key: keyOf(item), oldest: oldestDate(state.entries) })
    for (const entry of shownOf(state, kept[itemKey(item)])) {
      const id = `${entry.network}:${entry.id}`
      if (seen.has(id)) continue
      seen.add(id)
      all.push(entry)
    }
  }
  return { all: newestFirst(all), failed, paging, loading }
}

type FeedInput = {
  items: NetworkLibraryItem[]
  states: States
  kept: Record<string, FeedEntry[]>
  keyOf: (item: NetworkLibraryItem) => string
}

// The list as shown: down to the frontier (see useFeed), and how loading more goes.
const feedOf = (input: FeedInput) => {
  const { items, states, keyOf } = input
  const { all, failed, paging, loading } = gather(input)
  const next = paging.reduce<(typeof paging)[number] | null>(
    (newest, item) => (!newest || (item.oldest ?? '') > (newest.oldest ?? '') ? item : newest),
    null,
  )
  const frontier = next?.oldest ?? null
  const entries = next ? all.filter((entry) => frontier !== null && entry.created_at !== null && entry.created_at >= frontier) : all
  const done = items.map((item) => states[keyOf(item)]).filter((state) => state?.status === 'done')
  return {
    entries,
    loading,
    failed,
    total: items.length,
    next: next?.key ?? null,
    busy: done.some((state) => state.loadingMore),
    moreError: done.find((state) => state.moreError)?.moreError ?? null,
  }
}

// «Siguiendo»: what the followed items have published, newest first, page after page. Loads
// the first page of every item at once (the API caches; TikTok paces itself) and shows each
// as soon as it arrives. `kept`: what the database already had of each item
// ("network:kind:key"), shown with it.
//
// Shown only down to the `frontier`: the oldest post loaded of the item with more pages whose
// oldest is the newest. Below it, that item's next page may still bring posts, which would
// land above what is on screen. `loadMore` asks that item's next page and moves it down.
export const useFeed = (
  items: NetworkLibraryItem[],
  loaderOf: (network: string) => FeedLoader | undefined,
  reload = 0,
  kept: Record<string, FeedEntry[]> = {},
) => {
  const [states, setStates] = useState<Record<string, ItemState>>({})
  const stateKey = (item: NetworkLibraryItem) => `${reload}|${itemKey(item)}`

  useEffect(() => {
    const controller = new AbortController()
    for (const item of items) {
      const loader = loaderOf(item.network)
      // Keyed by reload round too: a new round has no state yet, so it shows as loading.
      const key = `${reload}|${itemKey(item)}`
      if (loader && states[key]?.status !== 'done') loadFirstPage({ item, key, loader, signal: controller.signal, setStates })
    }
    return () => controller.abort()
    // `states` is read only to skip finished items; reacting to it would reload in a loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, loaderOf, reload])

  // stateKey depends only on `reload`.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const feed = useMemo(() => feedOf({ items, states, kept, keyOf: stateKey }), [items, states, reload, kept])

  // The next page of the item that holds the list back (the frontier's).
  const loadMore = () => {
    const key = feed.next
    const state = key ? states[key] : undefined
    if (!key || state?.status !== 'done' || !state.next || state.loadingMore) return
    const controller = new AbortController()
    setStates((current) => ({ ...current, [key]: { ...state, loadingMore: true, moreError: undefined } }))
    state
      .next(controller.signal)
      .then((page) =>
        setStates((current) => {
          const now = current[key]
          if (now?.status !== 'done') return current
          return {
            ...current,
            [key]: {
              status: 'done',
              entries: [...now.entries, ...page.entries],
              extra: [...now.extra, ...(page.extra ?? [])],
              next: page.next,
            },
          }
        }),
      )
      .catch((error: unknown) =>
        setStates((current) => {
          const now = current[key]
          if (now?.status !== 'done') return current
          return { ...current, [key]: { ...now, loadingMore: false, moreError: errorMessage(error) } }
        }),
      )
  }

  return { ...feed, hasMore: feed.next !== null, loadMore }
}
