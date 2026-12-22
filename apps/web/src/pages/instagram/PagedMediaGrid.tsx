import { useState } from 'react'
import type { InstagramMediaSummary } from '@social-apis/instagram/api-types'
import { MediaGrid } from '../../components/MediaGrid'
import { apiGet } from '../../lib/api'
import { toGridItem } from './shared'

type Batch = { next_cursor: string | null } & ({ posts: InstagramMediaSummary[] } | { reels: InstagramMediaSummary[] })

const itemsOf = (batch: Batch) => ('posts' in batch ? batch.posts : batch.reels)

// A grid that starts with `initial` and loads the next batches with "Cargar más":
// `pathFor(cursor)` is the endpoint of the batch after that cursor.
export const PagedMediaGrid = ({
  initial,
  cursor: initialCursor,
  pathFor,
  noun = 'publicaciones',
  empty,
}: {
  initial: InstagramMediaSummary[]
  cursor: string | null
  pathFor: (cursor: string) => string
  noun?: string
  empty?: string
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

  return (
    <>
      <MediaGrid items={items.map(toGridItem)} empty={empty} />
      {(cursor || items.length > initial.length || error) && (
        <div className="load-more">
          {cursor ? (
            <button type="button" className="primary-button" onClick={loadMore} disabled={loading}>
              {loading ? 'Cargando…' : 'Cargar más'}
            </button>
          ) : (
            <p className="muted">No hay más {noun}.</p>
          )}
          {error && <p className="error-text">No se pudieron cargar más: {error}</p>}
          <small className="muted">
            {items.length} {noun}
          </small>
        </div>
      )}
    </>
  )
}
