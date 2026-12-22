import { useSearchParams } from 'react-router'
import type { ThreadsSearchPosts } from '@social-apis/threads/api-types'
import { PostList } from '../../components/PostCard'

type Result = ThreadsSearchPosts['threads'][number]
type Filter = 'all' | 'top' | 'recent'
type Order = 'relevance' | 'newest' | 'likes'

// The API merges the "Top" and "Recent" tabs of Threads; `found_in` says where each thread was.
const FILTERS: { id: Filter; label: string; test: (thread: Result) => boolean }[] = [
  { id: 'all', label: 'Todos', test: () => true },
  { id: 'top', label: 'Destacados', test: (thread) => thread.found_in.some((source) => source.endsWith('top')) },
  { id: 'recent', label: 'Recientes', test: (thread) => thread.found_in.some((source) => source.endsWith('recent')) },
]

const ORDERS: { id: Order; label: string }[] = [
  { id: 'relevance', label: 'Relevancia' },
  { id: 'newest', label: 'Más recientes' },
  { id: 'likes', label: 'Más likes' },
]

const sorters: Record<Order, ((a: Result, b: Result) => number) | null> = {
  relevance: null, // as the API returns them
  newest: (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
  likes: (a, b) => b.likes - a.likes,
}

const pick = <T extends string>(value: string | null, options: { id: T }[]) =>
  options.find((option) => option.id === value)?.id ?? options[0].id

export const SearchResults = ({ threads, empty }: { threads: Result[]; empty: string }) => {
  const [params, setParams] = useSearchParams()
  const filter = pick(params.get('filtro'), FILTERS)
  const order = pick(params.get('orden'), ORDERS)

  const set = (key: string, value: string, fallback: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value === fallback) next.delete(key)
        else next.set(key, value)
        return next
      },
      { replace: true },
    )

  const active = FILTERS.find((option) => option.id === filter)!
  const shown = threads.filter(active.test)
  const sorter = sorters[order]
  if (sorter) shown.sort(sorter)

  return (
    <>
      {threads.length > 0 && (
        <div className="results-bar">
          <div className="segmented" role="group" aria-label="Filtrar">
            {FILTERS.map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={option.id === filter}
                onClick={() => set('filtro', option.id, 'all')}
              >
                {option.label} <span className="muted">{threads.filter(option.test).length}</span>
              </button>
            ))}
          </div>
          <label className="order-select">
            <span className="muted">Ordenar por</span>
            <select value={order} onChange={(event) => set('orden', event.target.value, 'relevance')}>
              {ORDERS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      <PostList posts={shown} empty={empty} />
    </>
  )
}
