import type { CSSProperties } from 'react'
import { Navigate, useSearchParams } from 'react-router'
import { NetworkMark } from '../components/NetworkMark'
import { NETWORKS } from '../networks'
import { SearchResults } from './SearchResults'

// Results of the general search: profiles and posts side by side, of one network or of
// all of them mixed («Todas»).
export const GlobalSearchPage = () => {
  const [params, setParams] = useSearchParams()
  const query = params.get('q')?.trim() ?? ''
  const current = NETWORKS.find((network) => network.id === params.get('tab'))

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
      <header className="search-header">
        <p className="muted">Resultados para</p>
        <h1>«{query}»</h1>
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

      {/* key: start fresh when switching networks or queries. */}
      <SearchResults key={`${current?.id ?? 'all'}:${query}`} networks={current ? [current] : NETWORKS} query={query} />
    </div>
  )
}
