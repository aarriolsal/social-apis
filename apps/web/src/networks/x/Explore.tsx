import { Link } from 'react-router'
import { JsonLinks } from '../../components/JsonLinks'
import { FeedTimeline } from '../../components/library/ForYou'
import { LoadMore } from '../../components/LoadMore'
import { Loading } from '../../components/States'
import { isLoading, uniqueEntries, usePagedSources } from '../../lib/sources'
import { useXExplore } from './exploreFeed'
import { FeedFilters } from '../../components/library/FeedFilters'
import { useFeedFilter } from '../../lib/feedFilters'

// «Explorar» of X: the account's «Para ti», what X recommends to it (x.com/home), page after
// page. Logged out X has no home: it asks to connect the account.
export const XExplorePage = () => {
  const explore = useXExplore()
  const paged = usePagedSources([explore])
  const state = paged.states[0]
  const filters = useFeedFilter(['x'])
  const entries = filters.apply(uniqueEntries(paged.lists[0]))

  if (explore && 'unavailable' in explore)
    return (
      <div className="error-state" role="status">
        <strong>Hace falta tu cuenta de X</strong>
        <span>
          «Explorar» es el «Para ti» de x.com, lo que X recomienda a tu cuenta. <Link to="/perfil?tab=accounts">Conecta tu cuenta</Link>{' '}
          para verlo.
        </span>
      </div>
    )

  return (
    <section className="for-you">
      <div className="tab-toolbar">
        <FeedFilters networks={['x']} />
      </div>
      {entries.length > 0 && (
        <FeedTimeline
          entries={entries}
          footer={<LoadMore hasMore={paged.hasMore} loading={paged.loading} error={paged.error} onLoad={() => void paged.loadMore()} />}
        />
      )}
      {isLoading(state) && <Loading rows={3} />}
      {state.status === 'error' && <p className="muted feed-failed">No se pudo cargar el «Para ti» de X: {state.error.message}.</p>}
      {state.status === 'success' && !entries.length && (
        <>
          <p className="hint">{filters.count ? 'Nada de lo cargado cumple estos filtros.' : 'X no recomienda nada ahora.'}</p>
          {filters.count > 0 && (
            <LoadMore hasMore={paged.hasMore} loading={paged.loading} error={paged.error} onLoad={() => void paged.loadMore()} />
          )}
        </>
      )}
      <JsonLinks paths={explore && 'path' in explore ? [explore.path] : []} />
    </section>
  )
}
