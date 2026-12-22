import type { CSSProperties } from 'react'
import { Link, useSearchParams } from 'react-router'
import { NetworkMark } from '../components/NetworkMark'
import { SmartSearch } from '../components/SmartSearch'
import { GLOBAL_SEARCH } from '../lib/globalSource'
import { NETWORKS } from '../networks'

const networks = NETWORKS.filter((network) => network.enabled && network.SearchSection)

// Results of the general search: a card per network ("Todas"), or every result of one.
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

  if (!query) {
    return (
      <div className="search-empty">
        <h1>Buscar en todas las redes</h1>
        <p className="muted">Un nombre, un @usuario, un #tema o el enlace de un post o vídeo.</p>
        <SmartSearch source={GLOBAL_SEARCH} size="large" autoFocus />
      </div>
    )
  }

  return (
    <div className={current ? 'search-results' : 'search-results wide'}>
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

      {current?.SearchSection ? (
        // key: start fresh (filters, scroll) when switching networks or queries.
        <section key={`${current.id}:${query}`} className="network-results">
          <current.SearchSection query={query} full />
        </section>
      ) : (
        <div className="result-cards">
          {networks.map(({ id, name, color, mark, SearchSection, path }) => (
            <section key={`${id}:${query}`} className="result-card" style={{ '--network': color } as CSSProperties}>
              <header className="result-card-head">
                <Link to={path} className="result-card-title">
                  <NetworkMark network={{ name, color, mark }} size={24} />
                  <h2>{name}</h2>
                </Link>
                <button type="button" className="text-button" onClick={() => select(id)}>
                  Ver todo →
                </button>
              </header>
              <div className="result-card-body">{SearchSection && <SearchSection query={query} />}</div>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
