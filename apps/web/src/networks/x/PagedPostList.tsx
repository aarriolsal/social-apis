import { useState } from 'react'
import type { XPost } from '@social-apis/x/api-types'
import { apiGet } from '../../lib/api'
import { PostList } from './PostCard'

type Batch = { posts: XPost[]; next_cursor: string | null }

// Posts that start with `initial` and load the next pages with "Cargar más":
// `pathFor(cursor)` is the endpoint of the page after that cursor.
export const PagedPostList = ({
  initial,
  cursor: initialCursor,
  pathFor,
  empty,
}: {
  initial: XPost[]
  cursor: string | null
  pathFor: (cursor: string) => string
  empty?: string
}) => {
  const [posts, setPosts] = useState(initial)
  const [cursor, setCursor] = useState(initialCursor)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadMore = async () => {
    if (!cursor) return
    setLoading(true)
    setError(null)
    try {
      const batch = await apiGet<Batch>(pathFor(cursor))
      setPosts((current) => [...current, ...batch.posts.filter((post) => !current.some((known) => known.id === post.id))])
      // X keeps answering with a cursor: stop when a page brings nothing new.
      setCursor(batch.posts.length ? batch.next_cursor : null)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <PostList posts={posts} empty={empty} />
      {posts.length > 0 && (
        <div className="load-more">
          {cursor ? (
            <button type="button" className="primary-button" onClick={loadMore} disabled={loading}>
              {loading ? 'Cargando…' : 'Cargar más'}
            </button>
          ) : (
            <p className="muted">No hay más posts.</p>
          )}
          {error && <p className="error-text">No se pudieron cargar más: {error}</p>}
          <small className="muted">{posts.length} posts</small>
        </div>
      )}
    </>
  )
}
