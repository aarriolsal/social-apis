import { useState } from 'react'
import type { InstagramMediaSummary } from '@social-apis/instagram/api-types'
import { MediaGrid } from './MediaGrid'
import { apiGet } from '../../lib/api'
import { toGridItem } from './shared'
import { LoadMore } from '../../components/LoadMore'

type Batch = { next_cursor: string | null } & ({ posts: InstagramMediaSummary[] } | { reels: InstagramMediaSummary[] })

const itemsOf = (batch: Batch) => ('posts' in batch ? batch.posts : batch.reels)

// A grid that starts with `initial` and loads the next batches as the end comes near:
// `pathFor(cursor)` is the endpoint of the batch after that cursor. `show`: which items go in
// the grid (the rest are skipped, e.g. reels in «Publicaciones»).
export const PagedMediaGrid = ({
  initial,
  cursor: initialCursor,
  pathFor,
  empty,
  show = () => true,
}: {
  initial: InstagramMediaSummary[]
  cursor: string | null
  pathFor: (cursor: string) => string
  empty?: string
  show?: (item: InstagramMediaSummary) => boolean
}) => {
  const [items, setItems] = useState(initial)
  const [cursor, setCursor] = useState(initialCursor)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadMore = async () => {
    if (!cursor) return
    setLoading(true)
    setError(null)
    try {
      const batch = await apiGet<Batch>(pathFor(cursor))
      // Skip repeats, in case a batch overlaps the previous one.
      setItems((current) => [...current, ...itemsOf(batch).filter((item) => !current.some((known) => known.id === item.id))])
      setCursor(batch.next_cursor)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setLoading(false)
    }
  }

  const shown = items.filter(show)
  return (
    <>
      {/* Nothing shown yet but more to come: no «empty» while the next batches load. */}
      {(shown.length > 0 || !cursor) && <MediaGrid items={shown.map(toGridItem)} empty={empty} />}
      <LoadMore hasMore={Boolean(cursor)} loading={loading} error={error} onLoad={() => void loadMore()} />
    </>
  )
}
