import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icons'
import { JsonLinks } from '../components/JsonLinks'
import { FeedTimeline } from '../components/library/ForYou'
import { NetworkMark } from '../components/NetworkMark'
import { Loading } from '../components/States'
import type { FeedEntry } from '../lib/feed'
import { interleave, isLoading, useSources, type Source } from '../lib/sources'
import { listNames, NETWORKS, type Network } from '../networks'
import type { TrendFilterGroup } from '../networks/types'

// The filters live in the URL: ?redes=x,tiktok (none: all) and, for each network, its
// groups' choices as ?<network>_<group>=value (repeated when several).
type Update = (change: (params: URLSearchParams) => void) => void

const chosenOf = (params: URLSearchParams, network: string) => {
  const chosen: Record<string, string[]> = {}
  for (const [key, value] of params) if (key.startsWith(`${network}_`) && value) (chosen[key.slice(network.length + 1)] ??= []).push(value)
  return chosen
}

const onlyOf = (params: URLSearchParams, networks: Network[]) =>
  (params.get('redes') ?? '').split(',').filter((id) => networks.some((network) => network.id === id))

const SHOWN_OPTIONS = 40

// One group of a network's filters in the dialog: its options as chips.
const GroupOptions = ({
  network,
  group,
  params,
  update,
}: {
  network: Network
  group: TrendFilterGroup
  params: URLSearchParams
  update: Update
}) => {
  const key = `${network.id}_${group.id}`
  const chosen = params.getAll(key)
  const [all, setAll] = useState(false)
  const options = all ? group.options : group.options.slice(0, SHOWN_OPTIONS)
  const toggle = (value: string) =>
    update((next) => {
      const current = next.getAll(key)
      next.delete(key)
      const values = current.includes(value) ? current.filter((item) => item !== value) : group.multiple ? [...current, value] : [value]
      for (const item of values) next.append(key, item)
    })
  return (
    <div className="trend-filter-group">
      <h4>{group.label}</h4>
      {options.length > 0 && (
        <div className="filter-options">
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              className={chosen.includes(option.value) ? 'filter-option active' : 'filter-option'}
              aria-pressed={chosen.includes(option.value)}
              onClick={() => toggle(option.value)}
            >
              {option.label}
            </button>
          ))}
          {group.options.length > SHOWN_OPTIONS && (
            <button type="button" className="filter-joiner" onClick={() => setAll((value) => !value)}>
              {all ? 'Ver menos' : `Ver los ${group.options.length}`}
            </button>
          )}
        </div>
      )}
      {group.note && <p className="muted trend-filter-note">{group.note}</p>}
    </div>
  )
}

// A network's own filters (its groups come from a hook: some load, or need its account).
const NetworkFilters = ({ network, params, update }: { network: Network; params: URLSearchParams; update: Update }) => {
  const groups = network.trendFilters!.useGroups()
  return (
    <section className="filter-panel-section">
      <h3 className="trend-filter-network">
        <NetworkMark network={network} size={16} /> {network.name}
      </h3>
      <p className="muted trend-filter-note">Sin elegir nada: {network.trendFilters!.unfiltered}.</p>
      {groups.map((group) => (
        <GroupOptions key={group.id} network={network} group={group} params={params} update={update} />
      ))}
    </section>
  )
}

const FilterDialog = ({
  open,
  onClose,
  networks,
  params,
  update,
}: {
  open: boolean
  onClose: () => void
  networks: Network[]
  params: URLSearchParams
  update: Update
}) => {
  const only = onlyOf(params, networks)
  const toggleNetwork = (id: string) =>
    update((next) => {
      const values = only.includes(id) ? only.filter((item) => item !== id) : [...only, id]
      if (values.length && values.length < networks.length) next.set('redes', values.join(','))
      else next.delete('redes')
    })
  const shown = networks.filter((network) => !only.length || only.includes(network.id))
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Filtrar tendencias"
      footer={
        <>
          <button type="button" className="secondary-button" onClick={() => update((next) => clearFilters(next, networks))}>
            Quitar filtros
          </button>
          <button type="button" className="primary-button" onClick={onClose}>
            Ver tendencias
          </button>
        </>
      }
    >
      <div className="filter-dialog">
        <section className="filter-panel-section">
          <h3>Redes</h3>
          <div className="filter-options">
            <button
              type="button"
              className={!only.length ? 'filter-option active' : 'filter-option'}
              aria-pressed={!only.length}
              onClick={() => update((next) => next.delete('redes'))}
            >
              Todas
            </button>
            {networks.map((network) => (
              <button
                key={network.id}
                type="button"
                className={only.includes(network.id) ? 'filter-option active' : 'filter-option'}
                aria-pressed={only.includes(network.id)}
                onClick={() => toggleNetwork(network.id)}
              >
                <NetworkMark network={network} size={16} /> {network.name}
              </button>
            ))}
          </div>
        </section>
        {shown
          .filter((network) => network.trendFilters)
          .map((network) => (
            <NetworkFilters key={network.id} network={network} params={params} update={update} />
          ))}
      </div>
    </Dialog>
  )
}

const clearFilters = (params: URLSearchParams, networks: Network[]) => {
  params.delete('redes')
  for (const key of [...params.keys()]) if (networks.some((network) => key.startsWith(`${network.id}_`))) params.delete(key)
}

// A network's choices in use, each removable (labels from its groups).
const NetworkPills = ({ network, params, update }: { network: Network; params: URLSearchParams; update: Update }) => {
  const groups = network.trendFilters!.useGroups()
  return (
    <>
      {groups.flatMap((group) =>
        params.getAll(`${network.id}_${group.id}`).map((value) => (
          <li key={`${group.id}:${value}`}>
            <button
              type="button"
              className="filter-pill active"
              title="Quitar"
              onClick={() =>
                update((next) => {
                  const key = `${network.id}_${group.id}`
                  const rest = next.getAll(key).filter((item) => item !== value)
                  next.delete(key)
                  for (const item of rest) next.append(key, item)
                })
              }
            >
              <NetworkMark network={network} size={14} />
              {group.options.find((option) => option.value === value)?.label ?? value}
              <Icon name="close" size={12} />
            </button>
          </li>
        )),
      )}
    </>
  )
}

// «Tendencias» of the home page: what's trending now in every network that has trends,
// mixed in one timeline. «Filtrar» opens a dialog: which networks, and each one's own
// filters (X: a Global Trending category, or the topics trending now with the account).
export const HomeTrends = () => {
  const withTrends = NETWORKS.filter((network) => network.trends)
  const without = NETWORKS.filter((network) => !network.trends)
  const [params, setParams] = useSearchParams()
  const [dialog, setDialog] = useState(false)
  const update: Update = (change) =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        change(next)
        return next
      },
      { replace: true },
    )

  const only = onlyOf(params, withTrends)
  const plan = withTrends
    .filter((network) => !only.length || only.includes(network.id))
    .map((network) => ({
      network,
      sources: network.trendFilters?.sources(chosenOf(params, network.id)) ?? [network.trends as Source<FeedEntry[]>],
    }))
  const states = useSources(plan.flatMap(({ sources }) => sources))
  // Each network's states, in the order of its sources.
  const shown = plan.map(({ network, sources }, index) => {
    const start = plan.slice(0, index).reduce((count, item) => count + item.sources.length, 0)
    return { network, sources, states: states.slice(start, start + sources.length) }
  })
  const entries = interleave(shown.flatMap(({ states }) => states.map((state) => (state.status === 'success' ? state.data : []))))
  const loading = shown.filter(({ states }) => states.some(isLoading))
  const failed = shown.filter(({ states }) => states.some((state) => state.status === 'error'))
  const filters =
    only.length +
    shown.reduce(
      (count, { network }) => count + Object.values(chosenOf(params, network.id)).reduce((sum, values) => sum + values.length, 0),
      0,
    )

  return (
    <section className="for-you">
      <div className="tab-toolbar">
        <button
          type="button"
          className={filters ? 'secondary-button trend-filter-button active' : 'secondary-button trend-filter-button'}
          onClick={() => setDialog(true)}
        >
          <Icon name="sliders" size={16} /> Filtrar
          {filters > 0 && <span className="archive-filter-count">{filters}</span>}
        </button>
        {filters > 0 && (
          <ul className="trend-filter-pills">
            {only.map((id) => {
              const network = withTrends.find((item) => item.id === id)!
              return (
                <li key={id}>
                  <button
                    type="button"
                    className="filter-pill active"
                    title="Quitar"
                    onClick={() =>
                      update((next) => {
                        const rest = only.filter((item) => item !== id)
                        if (rest.length) next.set('redes', rest.join(','))
                        else next.delete('redes')
                      })
                    }
                  >
                    <NetworkMark network={network} size={14} /> {network.name}
                    <Icon name="close" size={12} />
                  </button>
                </li>
              )
            })}
            {shown
              .filter(({ network }) => network.trendFilters && Object.keys(chosenOf(params, network.id)).length)
              .map(({ network }) => (
                <NetworkPills key={network.id} network={network} params={params} update={update} />
              ))}
          </ul>
        )}
        {without.length > 0 && !filters && (
          <span className="muted">
            {listNames(without)} no {without.length === 1 ? 'tiene' : 'tienen'} tendencias
          </span>
        )}
      </div>
      <FilterDialog open={dialog} onClose={() => setDialog(false)} networks={withTrends} params={params} update={update} />

      {entries.length > 0 && <FeedTimeline entries={entries} />}
      {loading.length > 0 &&
        (entries.length ? (
          <p className="muted load-more">Cargando las de {listNames(loading.map(({ network }) => network))}…</p>
        ) : (
          <Loading rows={3} />
        ))}
      {failed.map(({ network, states }) => (
        <p key={network.id} className="muted feed-failed">
          No se pudieron cargar las tendencias de {network.name}
          {states.map((state) => (state.status === 'error' ? `: ${state.error.message}` : '')).find(Boolean) ?? ''}.
        </p>
      ))}
      {!loading.length && !entries.length && !failed.length && (
        <p className="hint">{filters ? 'No hay tendencias con estos filtros ahora mismo.' : 'Ahora mismo no hay tendencias.'}</p>
      )}
      <JsonLinks paths={shown.flatMap(({ sources }) => sources.flatMap((item) => (item && 'path' in item ? [item.path] : [])))} />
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
