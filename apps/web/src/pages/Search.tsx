import type { CSSProperties } from 'react'
import { Navigate, useSearchParams } from 'react-router'
import { NetworkMark } from '../components/NetworkMark'
import { NETWORKS } from '../networks'
import { AllResults } from './SearchAll'

const networks = NETWORKS.filter((network) => network.enabled && network.results)

// Results of the general search: profiles and posts side by side, of one network or of
// all of them mixed («Todas»).
export const GlobalSearchPage = () => {
  const [params, setParams] = useSearchParams()
  const query = params.get('q')?.trim() ?? ''
  const current = networks.find((network) => network.id === params.get('tab'))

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
          <button type="button" role="tab" aria-selected={!current} className={!current ? 'filter-pill active' : 'filter-pill'} onClick={() => select(null)}>
            Todas
          </button>
          {networks.map((network) => (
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

      {current?.results ? (
        // key: start fresh (filters, scroll) when switching networks or queries.
        <div key={`${current.id}:${query}`} className="search-columns" style={{ '--network': current.color } as CSSProperties}>
          <section className="search-column">
            <h2 className="search-column-title">Perfiles</h2>
            <current.results.Profiles query={query} full />
          </section>
          <section className="search-column">
            <h2 className="search-column-title">{current.results.postsLabel}</h2>
            <current.results.Posts query={query} full />
          </section>
        </div>
      ) : (
        <AllResults key={query} query={query} />
      )}
    </div>
  )
}
