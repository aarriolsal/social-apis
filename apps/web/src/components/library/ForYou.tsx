import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { FollowedPosts } from '@social-apis/db/api-types'
import { invalidate, useApi } from '../../lib/api'
import { storedEntry } from '../../lib/archive'
import { useFeed, type FeedEntry } from '../../lib/feed'
import { useInDatabase, type NetworkLibraryItem } from '../../lib/library'
import { networkById } from '../../networks'
import { FeedPost } from './FeedPost'
import { Icon } from '../Icons'
import { LoadMore } from '../LoadMore'
import { ShownAccounts } from './ShownAccounts'
import { FeedFilters } from './FeedFilters'
import { useFeedFilter } from '../../lib/filters'
import { isUnseen, markSeen, useUnread, type Unread } from '../../lib/unread'

const PAGE = 20

const loaderOf = (network: string) => networkById(network)?.feed

// What the database kept of each followed item (the background jobs keep it fresh), by
// "network:kind:key": shown at once while the networks answer. Nothing without a database.
const useKept = (reload: number) => {
  const kept = useApi<FollowedPosts>(useInDatabase() ? '/api/library/feed' : null, reload)
  return useMemo(() => {
    const byItem: Record<string, FeedEntry[]> = {}
    if (kept.status !== 'success') return byItem
    for (const post of kept.data.posts)
      for (const item of post.items) {
        // Kept for a followed profile but by someone else: that profile reposted it.
        const [, kind, key] = item.split(':')
        const entry = storedEntry(post)
        const reposted = kind === 'profile' && entry.author.handle?.toLowerCase() !== key.toLowerCase()
        ;(byItem[item] ??= []).push(reposted ? { ...entry, repostedBy: key } : entry)
      }
    return byItem
  }, [kept])
}

// Posts of any network one under another, like a social network's timeline (also X's trends).
// On the left, the accounts that published them. `footer`: under the posts, in their column
// (what's loading, the next page).
export const FeedTimeline = ({ entries, footer }: { entries: FeedEntry[]; footer?: ReactNode }) => (
  <div className="feed-layout">
    <ShownAccounts entries={entries} />
    <div className="feed-timeline">
      {entries.map((entry) => (
        <FeedPost key={`${entry.network}:${entry.id}`} entry={entry} />
      ))}
      {footer}
    </div>
  </div>
)

// «Siguiendo»: what the followed profiles, tags… have published, mixed and newest first.
// `start`: what to show instead while nothing is followed (a network's search and shortcuts).
export const ForYou = ({ items, start }: { items: NetworkLibraryItem[]; start?: ReactNode }) => {
  const [reload, setReload] = useState(0)
  const [shown, setShown] = useState(PAGE)
  const kept = useKept(reload)
  const networks = [...new Set(items.map((item) => item.network))]
  const filters = useFeedFilter(networks)
  // The networks chosen decide what is loaded: the same items (and pages) as each network's own
  // «Siguiendo».
  const chosen = filters.filter.networks.join(',')
  const loaded = useMemo(() => (chosen ? items.filter((item) => chosen.split(',').includes(item.network)) : items), [items, chosen])
  const feed = useFeed(loaded, loaderOf, reload, kept)
  // What was seen before opening it: what came after shows as new while here, though it is
  // marked seen at once (the menu's count goes).
  const unread = useUnread()
  const [seenBefore, setSeenBefore] = useState<Unread['seen'] | null>(null)
  if (unread && !seenBefore) setSeenBefore(unread.seen)
  const networksKey = networks.join(',')
  useEffect(() => {
    if (seenBefore && networksKey) void markSeen(networksKey.split(','))
  }, [seenBefore, networksKey])
  const fresh = useMemo(
    () => feed.entries.map((entry) => (isUnseen(seenBefore, entry) ? { ...entry, isNew: true } : entry)),
    [feed.entries, seenBefore],
  )
  const entries = filters.apply(fresh)
  // What arrived is shown 20 at a time; then the next pages of the items.
  const showMore = () => (entries.length > shown ? setShown((value) => value + PAGE) : feed.loadMore())
  const more = <LoadMore hasMore={entries.length > shown || feed.hasMore} loading={feed.busy} error={feed.moreError} onLoad={showMore} />
  const refresh = useCallback(() => {
    invalidate('/api/')
    setReload((value) => value + 1)
  }, [])

  return (
    <section className="for-you">
      {items.length > 0 && (
        <div className="tab-toolbar">
          <FeedFilters networks={networks} />
          <span className="section-actions">
            {feed.loading > 0 && (
              <span className="muted">
                Cargando {feed.loading} de {feed.total}…
              </span>
            )}
            <button type="button" className="text-button" onClick={refresh} disabled={feed.loading > 0}>
              <Icon name="refresh" size={14} /> Actualizar
            </button>
          </span>
        </div>
      )}

      {items.length === 0 && start ? (
        start
      ) : items.length === 0 ? (
        <div className="hint">
          <p>
            Pulsa <strong>Seguir</strong> en un perfil, tema, lugar o comunidad: aquí verás lo último que publica, junto con lo del resto de
            lo que sigues.
          </p>
        </div>
      ) : entries.length === 0 && !feed.hasMore ? (
        feed.loading > 0 ? (
          <div className="skeleton-card">
            <div className="skeleton skeleton-line" />
            <div className="skeleton skeleton-line short" />
          </div>
        ) : (
          <p className="hint">
            {filters.count ? 'Nada de lo que sigues cumple estos filtros.' : 'Lo que sigues no ha publicado nada que se pueda ver.'}
          </p>
        )
      ) : (
        <>
          <FeedTimeline entries={entries.slice(0, shown)} footer={more} />
        </>
      )}

      {feed.failed.length > 0 && (
        <p className="muted feed-failed">
          No se pudo cargar: {feed.failed.map((item) => item.label).join(', ')}. Pulsa «Actualizar» para volver a intentarlo.
        </p>
      )}
    </section>
  )
}
