import { useSearchParams } from 'react-router'
import { Tabs } from '../components/Tabs'
import { useAccountName } from '../lib/accounts'
import { useRecordVisit } from '../lib/library'
import { useTab } from '../lib/useTab'
import type { Network } from '../networks'
import { SearchHeader } from './SearchHeader'
import { SearchResults } from './SearchResults'
import { SEARCH_VIEWS } from './searchViews'

// A network's search page (/<network>/search?q=): the general search's, with only that
// network. Its results come from its definition (`find`), with its account if it has one.
export const NetworkSearchPage = ({ network }: { network: Network }) => {
  const [params] = useSearchParams()
  const query = params.get('q')?.trim() ?? ''
  const [view, setView] = useTab(SEARCH_VIEWS, 'ver')
  const account = useAccountName(network.id)
  const path = `${network.path}/search?q=${encodeURIComponent(query)}`
  useRecordVisit(
    network.id,
    query && account !== undefined ? { kind: 'search', key: query, label: `«${query}»`, path, account: account || null } : null,
  )

  if (!query) return <p className="empty">Escribe algo en el buscador.</p>

  return (
    <div className="search-results wide">
      <SearchHeader query={query} where={`En ${network.name}${account ? ` · con @${account}` : ''}`} color={network.color} />
      <Tabs tabs={SEARCH_VIEWS} current={view} onSelect={setView} sticky />
      <SearchResults key={`${view}:${query}`} networks={[network]} query={query} view={view} />
    </div>
  )
}
