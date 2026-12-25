import type { ReactNode } from 'react'
import type { FeedEntry, FeedSource } from '../../lib/feed'
import { usePagedFeed } from '../../lib/pagedFeed'
import { LoadMore } from '../LoadMore'
import { Loading } from '../States'
import { EntryGrid, type GridShape } from './EntryGrid'
import { FeedPost } from './FeedPost'
import { t } from '../../lib/i18n'

// Posts one under another, whole (text networks' lists).
export const EntryList = ({ entries, empty = t('entries.none') }: { entries: FeedEntry[]; empty?: string }) =>
  entries.length ? (
    <div className="feed-timeline entry-list">
      {entries.map((entry) => (
        <FeedPost key={`${entry.network}:${entry.id}`} entry={entry} />
      ))}
    </div>
  ) : (
    <p className="empty">{empty}</p>
  )

// The posts of a source page after page, as a grid of pictures or a list of posts: the next
// page loads as the end comes near. `id` names the source (a new one starts over); `hide`, a
// post left out (the one being seen); `after`, what goes under them once they are all there.
export const PagedEntries = ({
  id,
  load,
  layout,
  shape,
  showAuthor,
  empty,
  hide,
  paced = false,
  after,
  arrange,
}: {
  id: string | null
  load: FeedSource | null
  layout: 'grid' | 'list'
  shape?: GridShape
  showAuthor?: boolean
  empty?: string
  hide?: string
  // Only after the user scrolls (networks that limit bursts of requests).
  paced?: boolean
  after?: (entries: FeedEntry[]) => ReactNode
  // What is shown of what has arrived (replies grouped in their conversations…).
  arrange?: (entries: FeedEntry[]) => FeedEntry[]
}) => {
  const { state, more } = usePagedFeed(id, load)
  if (state.status === 'loading') return <Loading rows={3} />
  if (state.status === 'error') return <p className="error-text">{t('comments.failed', { error: state.message })}</p>
  const kept = hide ? state.entries.filter((entry) => entry.id !== hide) : state.entries
  const entries = arrange ? arrange(kept) : kept
  // Nothing to show yet but more to come (a page of only what's left out): no «empty» yet.
  const waiting = !entries.length && more.hasMore
  return (
    <>
      {!waiting &&
        (layout === 'grid' ? (
          <EntryGrid entries={entries} shape={shape} showAuthor={showAuthor} empty={empty} />
        ) : (
          <EntryList entries={entries} empty={empty} />
        ))}
      <LoadMore {...more} onlyAfterScroll={paced} />
      {!more.hasMore && after?.(entries)}
    </>
  )
}
