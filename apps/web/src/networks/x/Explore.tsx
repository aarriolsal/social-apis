import { Link } from 'react-router'
import { FeedFilters } from '../../components/library/FeedFilters'
import { PagedFeed } from '../../components/library/PagedFeed'
import { useFeedFilter } from '../../lib/filters'
import { sourcePaths, summarizeStates, uniqueEntries, usePagedSources } from '../../lib/sources'
import { useXExplore } from './exploreFeed'
import { NETWORK } from './shared'

const NETWORK_IDS = [NETWORK]
// Who the messages name (a network doesn't import the list of networks).
const X = { id: NETWORK, name: 'X' }

// «Explorar» of X: the account's «Para ti», what X recommends to it (x.com/home), page after
// page. Logged out X has no home: it asks to connect the account.
export const XExplorePage = () => {
  const explore = useXExplore()
  const paged = usePagedSources([explore])
  const status = summarizeStates([{ network: X, states: paged.states }])
  const filters = useFeedFilter(NETWORK_IDS)
  const entries = filters.apply(uniqueEntries(paged.lists[0]))

  if (status.unavailable.length)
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
        <FeedFilters networks={NETWORK_IDS} />
      </div>
      <PagedFeed
        entries={entries}
        more={paged.more}
        loading={status.loading}
        failed={status.failed}
        what="el «Para ti»"
        empty={filters.count ? 'Nada de lo cargado cumple estos filtros.' : 'X no recomienda nada ahora.'}
        paths={sourcePaths([explore])}
      />
    </section>
  )
}
