import type { ReactNode } from 'react'
import { Navigate } from 'react-router'
import { NetworkMark } from '../components/NetworkMark'
import { Tabs } from '../components/Tabs'
import { useAccountName, useAccountNames } from '../lib/accounts'
import { ALL_NETWORKS, useRecordVisit } from '../lib/library'
import { useTab, type Tab } from '../lib/useTab'
import { useUpdateParams } from '../lib/useUpdateParams'
import { listNames, NETWORKS, type Network } from '../networks'
import { SearchResults, type SearchView } from './SearchResults'
import { t } from '../lib/i18n'

const SEARCH_VIEWS: Tab<SearchView>[] = [
  { id: 'top', label: t('search.top') },
  { id: 'latest', label: t('search.latest') },
  { id: 'people', label: t('search.people') },
  { id: 'media', label: t('search.media') },
]

// What was searched, big and in italics, and where.
const SearchHeader = ({ query, where, color, children }: { query: string; where: string; color?: string; children?: ReactNode }) => (
  <header className="search-header" style={color ? { '--network': color } : undefined}>
    <div className="search-hero">
      <div className="search-hero-text">
        <p className="search-hero-eyebrow">{t('search.eyebrow')}</p>
        <h1>
          <em>{query}</em>
        </h1>
        <p className="muted">{where}</p>
      </div>
    </div>
    {children}
  </header>
)

// Todas / each network, in the general search.
const NetworkFilter = ({ current, onSelect }: { current: Network | undefined; onSelect: (id: string | null) => void }) => (
  <div className="network-filter" role="tablist" aria-label={t('search.networks')}>
    {[undefined, ...NETWORKS].map((network) => (
      <button
        key={network?.id ?? 'all'}
        type="button"
        role="tab"
        aria-selected={current === network}
        className={current === network ? 'filter-pill active' : 'filter-pill'}
        style={network ? { '--network': network.color } : undefined}
        onClick={() => onSelect(network?.id ?? null)}
      >
        {network ? (
          <>
            <NetworkMark network={network} size={18} /> {network.name}
          </>
        ) : (
          t('search.all')
        )}
      </button>
    ))}
  </div>
)

// Where it searches (a network or all of them) and with whose account, if one.
const whereText = (current: Network | undefined, account: string | null | undefined) =>
  `${t('search.where', { where: current ? current.name : listNames(NETWORKS) })}${account ? t('search.withAccount', { account }) : ''}`

// Keeps the search in the history, once it's known which account(s) its results use: the
// network's, or those of every network that has one. Gives the network's account.
const useSearchVisit = (network: Network | undefined, query: string) => {
  const account = useAccountName(network?.id ?? '')
  const accounts = useAccountNames(NETWORKS.filter((item) => item.account).map((item) => item.id))
  const usedAccount = network ? account : accounts
  useRecordVisit(
    network?.id ?? ALL_NETWORKS,
    query && usedAccount !== undefined
      ? {
          kind: 'search',
          key: query,
          label: `«${query}»`,
          ...(network ? {} : { sublabel: t('search.allNetworks') }),
          path: `${network?.path ?? ''}/search?q=${encodeURIComponent(query)}`,
          account: usedAccount || null,
        }
      : null,
  )
  return account
}

// A search's results in tabs: the most relevant, the latest, profiles and media. With
// `network`, that network's search (/<network>/search?q=); without it, the general one
// (/search?q=), of all networks mixed («Todas») or of the one chosen in its filter (?tab=).
export const SearchPage = ({ network }: { network?: Network }) => {
  const [params, update] = useUpdateParams()
  const query = params.get('q')?.trim() ?? ''
  const current = network ?? NETWORKS.find((item) => item.id === params.get('tab'))
  const [view, setView] = useTab(SEARCH_VIEWS, 'ver')
  const account = useSearchVisit(network, query)

  if (!query) return network ? <p className="empty">{t('search.typeSomething')}</p> : <Navigate to="/" replace />

  return (
    <div className="search-results wide">
      <SearchHeader query={query} color={current?.color} where={whereText(current, network ? account : undefined)}>
        {!network && <NetworkFilter current={current} onSelect={(id) => update({ tab: id })} />}
      </SearchHeader>
      <Tabs tabs={SEARCH_VIEWS} current={view} onSelect={setView} />
      {/* key: start fresh when switching networks, tabs or queries. */}
      <SearchResults key={`${current?.id ?? 'all'}:${view}:${query}`} networks={current ? [current] : NETWORKS} query={query} view={view} />
    </div>
  )
}
