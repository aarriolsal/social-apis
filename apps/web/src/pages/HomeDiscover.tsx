import { Fragment, useState } from 'react'
import { useSearchParams } from 'react-router'
import { MultiSelect, SingleSelect } from '../components/Choice'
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

// The networks with filters of their own (fixed: their hooks are always called, in order).
const FILTERABLE = NETWORKS.filter((network) => network.trendFilters)

type FilterTab = { id: string; label: string; count: number; network?: Network; group?: TrendFilterGroup }

// The networks' filter groups, by network id (each network's hook: some load, or need its account).
const useFilterGroups = () => {
  const groups: Record<string, TrendFilterGroup[]> = {}
  // oxlint-disable-next-line react-hooks/rules-of-hooks -- FILTERABLE never changes: same hooks, same order.
  for (const network of FILTERABLE) groups[network.id] = network.trendFilters!.useGroups()
  return groups
}

// «Filtrar» of «Tendencias»: tabs on the left (the networks, then each network's groups:
// country, language, category, topics…), the chosen tab's options on the right.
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
  const groups = useFilterGroups()
  const [current, setCurrent] = useState('networks')
  const only = onlyOf(params, networks)
  const tabs: FilterTab[] = [
    { id: 'networks', label: 'Redes', count: only.length },
    ...FILTERABLE.filter((network) => !only.length || only.includes(network.id)).flatMap((network) =>
      groups[network.id].map((group) => ({
        id: `${network.id}_${group.id}`,
        label: group.label,
        count: params.getAll(`${network.id}_${group.id}`).length,
        network,
        group,
      })),
    ),
  ]
  const tab = tabs.find((item) => item.id === current) ?? tabs[0]
  const setValues = (key: string, values: string[]) =>
    update((next) => {
      next.delete(key)
      for (const value of values) next.append(key, value)
    })

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Filtrar tendencias"
      size="wide"
      flush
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
      <div className="filter-tabs">
        <nav className="filter-tabs-nav" aria-label="Filtros">
          {tabs.map((item, index) => (
            <Fragment key={item.id}>
              {item.network && item.network !== tabs[index - 1]?.network && (
                <span className="filter-tabs-network">
                  <NetworkMark network={item.network} size={14} /> {item.network.name}
                </span>
              )}
              <button
                type="button"
                className={item.id === tab.id ? 'filter-tab active' : 'filter-tab'}
                aria-current={item.id === tab.id}
                onClick={() => setCurrent(item.id)}
              >
                {item.label}
                {item.count > 0 && <span className="filter-tab-count">{item.count}</span>}
              </button>
            </Fragment>
          ))}
        </nav>
        <section className="filter-tabs-panel" key={tab.id}>
          {tab.group && tab.network ? (
            <>
              <h3>{tab.group.label}</h3>
              <p className="muted filter-tabs-note">
                {tab.group.note ? `${tab.group.note} ` : ''}Sin elegir nada en {tab.network.name}: {tab.network.trendFilters!.unfiltered}.
              </p>
              {tab.group.multiple ? (
                <MultiSelect
                  label={tab.group.label}
                  options={tab.group.options}
                  values={params.getAll(tab.id)}
                  onChange={(values) => setValues(tab.id, values)}
                />
              ) : (
                <SingleSelect
                  label={tab.group.label}
                  options={tab.group.options}
                  value={params.get(tab.id)}
                  none={tab.group.none ?? 'Cualquiera'}
                  onChange={(value) => setValues(tab.id, value ? [value] : [])}
                />
              )}
            </>
          ) : (
            <>
              <h3>Redes</h3>
              <p className="muted filter-tabs-note">De qué redes ver las tendencias. Cada una con filtros propios tiene sus pestañas.</p>
              <MultiSelect
                label="Redes"
                options={networks.map((network) => ({ value: network.id, label: network.name }))}
                values={only}
                allLabel="Ninguna marcada: todas"
                searchable={false}
                onChange={(values) =>
                  update((next) => {
                    // Exactly what's marked (all marked too): none marked is all.
                    if (values.length) next.set('redes', values.join(','))
                    else next.delete('redes')
                  })
                }
              />
            </>
          )}
        </section>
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
