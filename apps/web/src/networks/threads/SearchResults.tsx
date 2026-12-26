import { useUpdateParams } from '../../lib/useUpdateParams'
import type { ThreadsSearchPosts } from '@social-apis/threads/apiTypes'
import { EntryList } from '../../components/library/PagedEntries'
import { threadsEntry } from './feed'
import { t } from '../../lib/i18n'

type Result = ThreadsSearchPosts['threads'][number]
type Filter = 'all' | 'top' | 'recent'
type Order = 'relevance' | 'newest' | 'likes'

// The API merges the "Top" and "Recent" tabs of Threads; `found_in` says where each thread was.
const FILTERS: { id: Filter; label: string; test: (thread: Result) => boolean }[] = [
  { id: 'all', label: t('net.all'), test: () => true },
  { id: 'top', label: t('net.top'), test: (thread) => thread.found_in.some((source) => source.endsWith('top')) },
  { id: 'recent', label: t('net.recent'), test: (thread) => thread.found_in.some((source) => source.endsWith('recent')) },
]

const ORDERS: { id: Order; label: string }[] = [
  { id: 'relevance', label: t('net.relevance') },
  { id: 'newest', label: t('net.newest') },
  { id: 'likes', label: t('net.mostLikes') },
]

const sorters: Record<Order, ((a: Result, b: Result) => number) | null> = {
  relevance: null, // as the API returns them
  newest: (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
  likes: (a, b) => b.likes - a.likes,
}

const pick = <T extends string>(value: string | null, options: { id: T }[]) =>
  options.find((option) => option.id === value)?.id ?? options[0].id

export const SearchResults = ({ threads, empty }: { threads: Result[]; empty: string }) => {
  const [params, update] = useUpdateParams()
  const filter = pick(params.get('filtro'), FILTERS)
  const order = pick(params.get('orden'), ORDERS)

  const set = (key: string, value: string, fallback: string) => update({ [key]: value === fallback ? null : value })

  const active = FILTERS.find((option) => option.id === filter) ?? FILTERS[0]
  const shown = threads.filter(active.test)
  const sorter = sorters[order]
  if (sorter) shown.sort(sorter)

  return (
    <>
      {threads.length > 0 && (
        <div className="results-bar">
          <div className="segmented" role="group" aria-label={t('net.filter')}>
            {FILTERS.map((option) => (
              <button key={option.id} type="button" aria-pressed={option.id === filter} onClick={() => set('filtro', option.id, 'all')}>
                {option.label} <span className="muted">{threads.filter(option.test).length}</span>
              </button>
            ))}
          </div>
          <label className="order-select">
            <span className="muted">{t('net.sortBy')}</span>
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
      <EntryList entries={shown.map((post) => threadsEntry(post))} empty={empty} />
    </>
  )
}
