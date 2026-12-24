import type { CSSProperties } from 'react'
import { Navigate, useSearchParams } from 'react-router'
import { NetworkMark } from '../components/NetworkMark'
import { Tabs } from '../components/Tabs'
import { useTab, type Tab } from '../lib/useTab'
import { useAccountNames } from '../lib/accounts'
import { ALL_NETWORKS, useRecordVisit } from '../lib/library'
import { NETWORKS } from '../networks'
import { SearchResults, type SearchView } from './SearchResults'

const VIEWS: Tab<SearchView>[] = [
  { id: 'top', label: 'Destacados' },
  { id: 'latest', label: 'Recientes' },
  { id: 'people', label: 'Perfiles' },
  { id: 'media', label: 'Multimedia' },
]

// Results of the general search, of one network or of all of them mixed («Todas»), in
// tabs: the most relevant, the latest, profiles and media.
export const GlobalSearchPage = () => {
  const [params, setParams] = useSearchParams()
  const query = params.get('q')?.trim() ?? ''
  const current = NETWORKS.find((network) => network.id === params.get('tab'))
  const [view, setView] = useTab(VIEWS, 'ver')
  // The accounts its results use: those of the networks that search with one.
  const accounts = useAccountNames(NETWORKS.filter((network) => network.account).map((network) => network.id))
  useRecordVisit(
    ALL_NETWORKS,
    query && accounts !== undefined
      ? {
          kind: 'search',
          key: query,
          label: `«${query}»`,
          sublabel: 'Todas las redes',
          path: `/search?q=${encodeURIComponent(query)}`,
          account: accounts,
        }
      : null,
  )

  const select = (id: string | null) =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        if (id) next.set('tab', id)
        else next.delete('tab')
        return next
      },
      { replace: true },
    )

  // Without text there is nothing to show: the search box is on the home page.
  if (!query) return <Navigate to="/" replace />

  return (
    <div className="search-results wide">
      <header className="search-header" style={current ? ({ '--network': current.color } as CSSProperties) : undefined}>
        <div className="search-hero">
          <div className="search-hero-text">
            <p className="search-hero-eyebrow">Resultados de búsqueda</p>
            <h1>
              <em>{query}</em>
            </h1>
            <p className="muted">
              {current
                ? `En ${current.name}`
                : `En ${NETWORKS.map((network) => network.name)
                    .join(', ')
                    .replace(/, ([^,]*)$/, ' y $1')}`}
            </p>
          </div>
        </div>
        <div className="network-filter" role="tablist" aria-label="Redes">
          <button
            type="button"
            role="tab"
            aria-selected={!current}
            className={!current ? 'filter-pill active' : 'filter-pill'}
            onClick={() => select(null)}
          >
            Todas
          </button>
          {NETWORKS.map((network) => (
            <button
              key={network.id}
              type="button"
              role="tab"
              aria-selected={current?.id === network.id}
              className={current?.id === network.id ? 'filter-pill active' : 'filter-pill'}
              style={{ '--network': network.color } as CSSProperties}
              onClick={() => select(network.id)}
            >
              <NetworkMark network={network} size={18} /> {network.name}
            </button>
          ))}
        </div>
      </header>

      <Tabs tabs={VIEWS} current={view} onSelect={setView} sticky />
      {/* key: start fresh when switching networks, tabs or queries. */}
      <SearchResults key={`${current?.id ?? 'all'}:${view}:${query}`} networks={current ? [current] : NETWORKS} query={query} view={view} />
    </div>
  )
}
