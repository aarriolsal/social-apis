import { useState } from 'react'
import { MultiSelect } from '../components/Choice'
import { FilterButton, FilterPill, FilterTabsDialog, GroupChoice, type FilterTab } from '../components/FilterTabs'
import { JsonLinks } from '../components/JsonLinks'
import { FeedTimeline } from '../components/library/ForYou'
import { NetworkMark } from '../components/NetworkMark'
import { PeriodChips } from '../components/PeriodChips'
import { Loading } from '../components/States'
import { LoadMore } from '../components/LoadMore'
import { useFeedFilter } from '../lib/feedFilters'
import { FeedFilters } from '../components/library/FeedFilters'
import { interleave, isLoading, uniqueEntries, useGrowingInterleave, usePagedSources } from '../lib/sources'
import { listNames, NETWORKS, type Network } from '../networks'
import { TREND_PERIODS } from '../lib/periods'
import { useTab } from '../lib/useTab'
import { useUpdateParams } from '../lib/useUpdateParams'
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

// The networks' filter groups, by network id (each network's hook: some load, or need its account).
const useFilterGroups = (params: URLSearchParams) => {
  const groups: Record<string, TrendFilterGroup[]> = {}
  // oxlint-disable-next-line react-hooks/rules-of-hooks -- FILTERABLE never changes: same hooks, same order.
  for (const network of FILTERABLE) groups[network.id] = network.trendFilters!.useGroups(chosenOf(params, network.id))
  return groups
}

const clearFilters = (params: URLSearchParams, networks: Network[]) => {
  params.delete('redes')
  for (const key of [...params.keys()]) if (networks.some((network) => key.startsWith(`${network.id}_`))) params.delete(key)
}

const setValues = (params: URLSearchParams, key: string, values: string[]) => {
  params.delete(key)
  for (const value of values) params.append(key, value)
}

// The dialog's tabs: the networks, then each shown network's groups (country, language,
// category, topics…) under its name.
const filterTabs = (
  networks: Network[],
  groups: Record<string, TrendFilterGroup[]>,
  params: URLSearchParams,
  update: Update,
): FilterTab[] => {
  const only = onlyOf(params, networks)
  return [
    {
      id: 'networks',
      label: 'Redes',
      count: only.length,
      note: 'De qué redes ver las tendencias (al menos una). Cada una con filtros propios tiene sus pestañas; si eliges alguno, solo salen las redes con filtros elegidos.',
      content: (
        <MultiSelect
          label="Redes"
          options={networks.map((network) => ({ value: network.id, label: network.name }))}
          // Nothing in the URL is all of them, marked.
          values={only.length ? only : networks.map((network) => network.id)}
          searchable={false}
          clearable={false}
          onChange={(values) =>
            update((next) => {
              // At least one: unmarking the last one does nothing.
              if (!values.length) return
              if (values.length === networks.length) next.delete('redes')
              else next.set('redes', values.join(','))
            })
          }
        />
      ),
    },
    ...FILTERABLE.filter((network) => !only.length || only.includes(network.id)).flatMap((network) =>
      groups[network.id].map((group, index) => {
        const key = `${network.id}_${group.id}`
        return {
          id: key,
          label: group.label,
          count: params.getAll(key).length,
          section:
            index === 0 ? (
              <>
                <NetworkMark network={network} size={14} /> {network.name}
              </>
            ) : undefined,
          note: `${group.note ? `${group.note} ` : ''}Sin elegir nada en ${network.name}: ${network.trendFilters!.unfiltered}.`,
          content: (
            <GroupChoice group={group} values={params.getAll(key)} onChange={(values) => update((next) => setValues(next, key, values))} />
          ),
        }
      }),
    ),
  ]
}

// A network's choices in use that ask for pills (its topics), each removable.
const NetworkPills = ({
  network,
  groups,
  params,
  update,
}: {
  network: Network
  groups: TrendFilterGroup[]
  params: URLSearchParams
  update: Update
}) => (
  <>
    {groups
      .filter((group) => group.pills)
      .flatMap((group) => {
        const key = `${network.id}_${group.id}`
        return params.getAll(key).map((value) => (
          <FilterPill
            key={`${key}:${value}`}
            onRemove={() =>
              update((next) =>
                setValues(
                  next,
                  key,
                  next.getAll(key).filter((item) => item !== value),
                ),
              )
            }
          >
            <NetworkMark network={network} size={14} />
            {group.options.find((option) => option.value === value)?.label ?? value}
          </FilterPill>
        ))
      })}
  </>
)

// «Tendencias» of the home page: what's trending now in every network that has trends,
// mixed in one timeline. «Filtrar» opens a dialog: which networks, and each one's own
// filters (X: a Global Trending category, or the topics trending now with the account).
export const HomeTrends = () => {
  const withTrends = NETWORKS.filter((network) => network.trends)
  const without = NETWORKS.filter((network) => !network.trends)
  const [params, update] = useUpdateParams()
  const [dialog, setDialog] = useState(false)
  const groups = useFilterGroups(params)
  const [period, setPeriod] = useTab(TREND_PERIODS, 'periodo')

  const only = onlyOf(params, withTrends)
  // A network's own filters chosen (X's country, topics…): only the networks filtered so, the
  // others' trends don't meet them.
  const filtered = withTrends.filter((network) => Object.keys(chosenOf(params, network.id)).length)
  const plan = withTrends
    .filter((network) => !only.length || only.includes(network.id))
    .filter((network) => !filtered.length || filtered.includes(network))
    .map((network) => ({
      network,
      sources: network.trendFilters?.sources(chosenOf(params, network.id), period) ?? [network.trends!(period)],
    }))
  const paged = usePagedSources(plan.flatMap(({ sources }) => sources))
  const states = paged.states
  // Each network's states, in the order of its sources.
  const shown = plan.map(({ network, sources }, index) => {
    const start = plan.slice(0, index).reduce((count, item) => count + item.sources.length, 0)
    return { network, sources, states: states.slice(start, start + sources.length) }
  })
  const entries = uniqueEntries(interleave(paged.lists))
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
        <div className="trending-controls">
          <PeriodChips period={period} onSelect={setPeriod} />
          <FilterButton count={filters} onClick={() => setDialog(true)} />
        </div>
        {filters > 0 && (
          // Only the groups that ask for it (the topics): the rest is seen in the dialog.
          <ul className="trend-filter-pills">
            {shown
              .filter(({ network }) => network.trendFilters && Object.keys(chosenOf(params, network.id)).length)
              .map(({ network }) => (
                <NetworkPills key={network.id} network={network} groups={groups[network.id]} params={params} update={update} />
              ))}
          </ul>
        )}
        {without.length > 0 && !filters && (
          <span className="muted">
            {listNames(without)} no {without.length === 1 ? 'tiene' : 'tienen'} tendencias
          </span>
        )}
      </div>
      <FilterTabsDialog
        open={dialog}
        onClose={() => setDialog(false)}
        title="Filtrar tendencias"
        done="Ver tendencias"
        tabs={filterTabs(withTrends, groups, params, update)}
        onClear={() => update((next) => clearFilters(next, withTrends))}
      />

      {entries.length > 0 && (
        <FeedTimeline
          entries={entries}
          footer={
            loading.length ? (
              <p className="muted load-more">Cargando las de {listNames(loading.map(({ network }) => network))}…</p>
            ) : (
              <LoadMore hasMore={paged.hasMore} loading={paged.loading} error={paged.error} onLoad={() => void paged.loadMore()} />
            )
          }
        />
      )}
      {loading.length > 0 && !entries.length && <Loading rows={3} />}
      {failed.map(({ network, states }) => (
        <p key={network.id} className="muted feed-failed">
          No se pudieron cargar las tendencias de {network.name}
          {states.map((state) => (state.status === 'error' ? `: ${state.error.message}` : '')).find(Boolean) ?? ''}.
        </p>
      ))}
      {!loading.length && !entries.length && !failed.length && (
        <p className="hint">{filters ? 'No hay tendencias con estos filtros en este periodo.' : 'No hay tendencias en este periodo.'}</p>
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

// The networks that give something to discover (fixed: their hooks are always called, in order).
const EXPLORING = NETWORKS.filter((network) => network.useExplore)

// «Explorar»: what the networks give to discover (X's «Para ti» of the account, TikTok's
// videos…), mixed, page after page.
export const HomeExplore = () => {
  const sources = EXPLORING.map((network) => network.useExplore!())
  const paged = usePagedSources(sources)
  const shown = EXPLORING.map((network, index) => ({ network, state: paged.states[index] }))
  const loading = shown.filter(({ state }) => isLoading(state))
  // As they come, one of each network in turn; each later page below (useGrowingInterleave).
  const filters = useFeedFilter(EXPLORING.map((network) => network.id))
  const entries = filters.apply(useGrowingInterleave(paged.lists, !loading.length))
  const failed = shown.filter(({ state }) => state.status === 'error')
  const unavailable = shown.flatMap(({ network, state }) => (state.status === 'unavailable' ? [{ network, reason: state.reason }] : []))

  return (
    <section className="for-you">
      <div className="tab-toolbar">
        <FeedFilters networks={EXPLORING.map((network) => network.id)} />
        {unavailable.map(({ network, reason }) => (
          <span key={network.id} className="muted">
            Sin {network.name}: {reason}.
          </span>
        ))}
      </div>
      {entries.length > 0 && (
        <FeedTimeline
          entries={entries}
          footer={
            loading.length ? (
              <p className="muted load-more">Cargando lo de {listNames(loading.map(({ network }) => network))}…</p>
            ) : (
              <LoadMore hasMore={paged.hasMore} loading={paged.loading} error={paged.error} onLoad={() => void paged.loadMore()} />
            )
          }
        />
      )}
      {loading.length > 0 && !entries.length && <Loading rows={3} />}
      {failed.map(({ network, state }) => (
        <p key={network.id} className="muted feed-failed">
          No se pudo cargar lo de {network.name}
          {state.status === 'error' ? `: ${state.error.message}` : ''}.
        </p>
      ))}
      {!loading.length && !entries.length && !failed.length && (
        <p className="hint">{filters.count ? 'Nada de lo cargado cumple estos filtros.' : 'Nada que explorar ahora.'}</p>
      )}
      {!loading.length && !entries.length && filters.count > 0 && paged.hasMore && (
        <LoadMore hasMore={paged.hasMore} loading={paged.loading} error={paged.error} onLoad={() => void paged.loadMore()} />
      )}
      <JsonLinks paths={sources.flatMap((item) => (item && 'path' in item ? [item.path] : []))} />
    </section>
  )
}
