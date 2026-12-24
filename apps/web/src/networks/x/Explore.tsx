import { Link } from 'react-router'
import { JsonLinks } from '../../components/JsonLinks'
import { FeedTimeline } from '../../components/library/ForYou'
import { LoadMore } from '../../components/LoadMore'
import { Loading } from '../../components/States'
import { isLoading, uniqueEntries, usePagedSources } from '../../lib/sources'
import { useXExplore } from './exploreFeed'

// «Explorar» of X: the account's «Para ti», what X recommends to it (x.com/home), page after
// page. Logged out X has no home: it asks to connect the account.
export const XExplorePage = () => {
  const explore = useXExplore()
  const paged = usePagedSources([explore])
  const state = paged.states[0]
  const entries = uniqueEntries(paged.lists[0])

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
      {entries.length > 0 && (
        <FeedTimeline
          entries={entries}
          footer={<LoadMore hasMore={paged.hasMore} loading={paged.loading} error={paged.error} onLoad={() => void paged.loadMore()} />}
        />
      )}
      {isLoading(state) && <Loading rows={3} />}
      {state.status === 'error' && <p className="muted feed-failed">No se pudo cargar el «Para ti» de X: {state.error.message}.</p>}
      {state.status === 'success' && !entries.length && <p className="hint">X no recomienda nada ahora.</p>}
      <JsonLinks paths={explore && 'path' in explore ? [explore.path] : []} />
    </section>
  )
}
