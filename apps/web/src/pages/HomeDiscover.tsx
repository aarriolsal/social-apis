import { useState } from 'react'
import { JsonLinks } from '../components/JsonLinks'
import { FeedTimeline } from '../components/library/ForYou'
import { NetworkMark } from '../components/NetworkMark'
import { Loading } from '../components/States'
import type { FeedEntry } from '../lib/feed'
import { interleave, isLoading, useSources, type Source } from '../lib/sources'
import { listNames, NETWORKS } from '../networks'

// «Tendencias» of the home page: what's trending now in every network that has trends,
// mixed in one timeline, with a filter by network.
export const HomeTrends = () => {
  const withTrends = NETWORKS.filter((network) => network.trends)
  const without = NETWORKS.filter((network) => !network.trends)
  const states = useSources(withTrends.map((network) => network.trends as Source<FeedEntry[]>))
  const [only, setOnly] = useState<string | null>(null)

  const shown = withTrends
    .map((network, index) => ({ network, state: states[index] }))
    .filter(({ network }) => !only || network.id === only)
  const entries = interleave(shown.map(({ state }) => (state.status === 'success' ? state.data : [])))
  const loading = shown.filter(({ state }) => isLoading(state))
  const failed = shown.filter(({ state }) => state.status === 'error')

  return (
    <section className="for-you">
      <div className="tab-toolbar">
        <div className="chips" role="tablist" aria-label="Redes">
          {[null, ...withTrends].map((network) => (
            <button
              key={network?.id ?? 'all'}
              type="button"
              role="tab"
              aria-selected={only === (network?.id ?? null)}
              className={only === (network?.id ?? null) ? 'chip active' : 'chip'}
              onClick={() => setOnly(network?.id ?? null)}
            >
              {network && <NetworkMark network={network} size={16} />}
              {network ? network.name : 'Todas'}
            </button>
          ))}
        </div>
        {without.length > 0 && (
          <span className="muted">
            {listNames(without)} no {without.length === 1 ? 'tiene' : 'tienen'} tendencias
          </span>
        )}
      </div>

      {entries.length > 0 && <FeedTimeline entries={entries} />}
      {loading.length > 0 &&
        (entries.length ? (
          <p className="muted load-more">Cargando las de {listNames(loading.map(({ network }) => network))}…</p>
        ) : (
          <Loading rows={3} />
        ))}
      {failed.map(({ network, state }) => (
        <p key={network.id} className="muted feed-failed">
          No se pudieron cargar las tendencias de {network.name}
          {state.status === 'error' ? `: ${state.error.message}` : ''}.
        </p>
      ))}
      {!loading.length && !entries.length && !failed.length && <p className="hint">Ahora mismo no hay tendencias.</p>}
      <JsonLinks paths={shown.flatMap(({ network }) => (network.trends && 'path' in network.trends ? [network.trends.path] : []))} />
    </section>
  )
}

// «Directos» of the home page: the lives on air of every network that shows them.
export const HomeLive = () => {
  const withLive = NETWORKS.filter((network) => network.live)
  const without = NETWORKS.filter((network) => !network.live)
  return (
    <>
      <div className="tab-toolbar">
        <span className="muted">
          Directos en emisión de {listNames(withLive)}
          {without.length > 0 && ` (${listNames(without)} no los ${without.length === 1 ? 'enseña' : 'enseñan'} sin cuenta)`}.
        </span>
      </div>
      {withLive.map(({ id, name, live }) => (
        <section key={id}>
          {withLive.length > 1 && (
            <h2 className="subsection-title">
              <NetworkMark network={{ id, name }} size={18} /> {name}
            </h2>
          )}
          {live && <live.Rooms />}
        </section>
      ))}
      <JsonLinks paths={withLive.map((network) => network.live!.path)} />
    </>
  )
}
