import type { CSSProperties } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router'
import type { ContentSearch } from '@social-apis/db/api-types'
import { NetworkMark } from '../components/NetworkMark'
import { useApi } from '../lib/api'
import { NETWORKS } from '../networks'
import { SearchResults } from './SearchResults'

// How much of the query is in the archive (what was kept before), with a link to it.
const ArchiveHint = ({ query, network }: { query: string; network: string | null }) => {
  const params = new URLSearchParams({ q: query, limit: '1', ...(network ? { network } : {}) })
  const found = useApi<ContentSearch>(`/api/content/search?${params}`)
  if (found.status !== 'success' || !found.data.total) return null
  params.delete('limit')
  return (
    <p className="hint-inline archive-hint">
      <Link to={`/archivo?${params}`}>
        {found.data.total} {found.data.total === 1 ? 'publicación guardada' : 'publicaciones guardadas'} con «{query}» → ver en el Archivo
      </Link>
    </p>
  )
}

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
      <ArchiveHint key={query} query={query} network={current?.id ?? null} />
      <SearchResults key={`${current?.id ?? 'all'}:${query}`} networks={current ? [current] : NETWORKS} query={query} />
    </div>
  )
}
