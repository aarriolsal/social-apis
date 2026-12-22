import { useState, type CSSProperties } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router'
import { NetworkMark } from '../components/NetworkMark'
import { NETWORKS, type Network } from '../networks'

const networks = NETWORKS.filter((network) => network.enabled && network.results)

type Kind = 'profiles' | 'posts'

// A network's card in «Todas»: its own tabs switch between its profiles and its posts.
const ResultCard = ({ network, query, onMore }: { network: Network; query: string; onMore: () => void }) => {
  const [kind, setKind] = useState<Kind>('profiles')
  const results = network.results!
  const Part = kind === 'profiles' ? results.Profiles : results.Posts
  const kinds: [Kind, string][] = [
    ['profiles', 'Perfiles'],
    ['posts', results.postsLabel],
  ]
  return (
    <section className="result-card" style={{ '--network': network.color } as CSSProperties}>
      <header className="result-card-head">
        <Link to={network.path} className="result-card-title">
          <NetworkMark network={network} size={24} />
          <h2>{network.name}</h2>
        </Link>
        <button type="button" className="text-button" onClick={onMore}>
          Ver todo →
        </button>
      </header>
      <div className="result-card-tabs" role="tablist" aria-label={network.name}>
        {kinds.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={kind === id} className={kind === id ? 'tab active' : 'tab'} onClick={() => setKind(id)}>
            {label}
          </button>
        ))}
      </div>
      <div className="result-card-body">
        <Part key={kind} query={query} />
      </div>
    </section>
  )
}

// Results of the general search. One network: its profiles and its posts side by side.
// All of them: a card per network, each with tabs for its profiles or its posts.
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
        <div className="result-cards">
          {networks.map((network) => (
            <ResultCard key={`${network.id}:${query}`} network={network} query={query} onMore={() => select(network.id)} />
          ))}
        </div>
      )}
    </div>
  )
}
