import { useState } from 'react'
import { FilterButton, FilterTabsDialog, GroupChoice, GroupPills, type FilterTab } from '../components/FilterTabs'
import { NetworkChoice } from '../components/library/NetworkChoice'
import { PagedFeed } from '../components/library/PagedFeed'
import { NetworkMark } from '../components/NetworkMark'
import { PeriodChips } from '../components/PeriodChips'
import { chosenNetworks, NETWORKS_NOTE, setChosenNetworks, setParamValues } from '../lib/filters'
import { TREND_PERIODS } from '../lib/periods'
import { sourcePaths, summarizeStates, useGrowingInterleave, usePagedSources } from '../lib/sources'
import { useTab } from '../lib/useTab'
import { useUpdateParams } from '../lib/useUpdateParams'
import { listNames, NETWORKS, type Network } from '../networks'
import type { TrendFilterGroup } from '../networks/types'
import { t } from '../lib/i18n'

// The filters live in the URL: ?redes=x,tiktok (lib/filters) and, for each network, its
// groups' choices as ?<network>_<group>=value (repeated when several).
type Update = (change: (params: URLSearchParams) => void) => void

const WITH_TRENDS = NETWORKS.filter((network): network is Network & Required<Pick<Network, 'trends'>> => Boolean(network.trends))
const WITHOUT_TRENDS = NETWORKS.filter((network) => !network.trends)
const TREND_IDS = WITH_TRENDS.map((network) => network.id)

// The networks with filters of their own (fixed: their hooks are always called, in order).
const FILTERABLE = NETWORKS.filter((network): network is Network & Required<Pick<Network, 'trendFilters'>> => Boolean(network.trendFilters))

const groupKey = (network: Network, group: { id: string }) => `${network.id}_${group.id}`

const chosenOf = (params: URLSearchParams, network: string) => {
  const chosen: Record<string, string[]> = {}
  for (const [key, value] of params) if (key.startsWith(`${network}_`) && value) (chosen[key.slice(network.length + 1)] ??= []).push(value)
  return chosen
}

const countOf = (chosen: Record<string, string[]>) => Object.values(chosen).reduce((sum, values) => sum + values.length, 0)

// The networks' filter groups, by network id (each network's hook: some load, or need its account).
const useFilterGroups = (params: URLSearchParams) => {
  const groups: Record<string, TrendFilterGroup[]> = {}
  // oxlint-disable-next-line react-hooks/rules-of-hooks -- FILTERABLE never changes: same hooks, same order.
  for (const network of FILTERABLE) groups[network.id] = network.trendFilters.useGroups(chosenOf(params, network.id))
  return groups
}

const clearFilters = (params: URLSearchParams) => {
  setChosenNetworks(params, [])
  // A copy of the keys: deleting while going through them would skip some.
  for (const key of Array.from(params.keys())) if (WITH_TRENDS.some((network) => key.startsWith(`${network.id}_`))) params.delete(key)
}

// The dialog's tabs: the networks, then each shown network's groups (country, language,
// category, topics…) under its name.
const filterTabs = (groups: Record<string, TrendFilterGroup[]>, params: URLSearchParams, update: Update): FilterTab[] => {
  const only = chosenNetworks(params, TREND_IDS)
  return [
    {
      id: 'networks',
      label: t('feedFilters.networks'),
      count: only.length,
      note: t('home.trendsNetworksNote', { note: NETWORKS_NOTE }),
      content: <NetworkChoice networks={TREND_IDS} values={only} onChange={(ids) => update((next) => setChosenNetworks(next, ids))} />,
    },
    ...FILTERABLE.filter((network) => !only.length || only.includes(network.id)).flatMap((network) =>
      groups[network.id].map((group, index) => {
        const key = groupKey(network, group)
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
          note: `${group.note ? `${group.note} ` : ''}${t('home.trendsUnfiltered', { network: network.name, unfiltered: network.trendFilters.unfiltered })}`,
          content: (
            <GroupChoice
              group={group}
              values={params.getAll(key)}
              onChange={(values) => update((next) => setParamValues(next, key, values))}
            />
          ),
        }
      }),
    ),
  ]
}

// «Tendencias» of the home page: what's trending now in every network that has trends,
// mixed in one timeline. «Filtrar» opens a dialog: which networks, and each one's own
// filters (X: a Global Trending category, or the topics trending now with the account).
export const HomeTrends = () => {
  const [params, update] = useUpdateParams()
  const [dialog, setDialog] = useState(false)
  const groups = useFilterGroups(params)
  const [period, setPeriod] = useTab(TREND_PERIODS, 'periodo')

  const only = chosenNetworks(params, TREND_IDS)
  // A network's own filters chosen (X's country, topics…): only the networks filtered so, the
  // others' trends don't meet them.
  const filtered = WITH_TRENDS.filter((network) => countOf(chosenOf(params, network.id)))
  const plan = WITH_TRENDS.filter((network) => !only.length || only.includes(network.id))
    .filter((network) => !filtered.length || filtered.includes(network))
    .map((network) => ({
      network,
      sources: network.trendFilters?.sources(chosenOf(params, network.id), period) ?? [network.trends(period)],
    }))
  const sources = plan.flatMap((item) => item.sources)
  const paged = usePagedSources(sources)
  // Each network's states, in the order of its sources.
  const starts = plan.map((_, index) => plan.slice(0, index).reduce((count, item) => count + item.sources.length, 0))
  const status = summarizeStates(
    plan.map(({ network, sources }, index) => ({ network, states: paged.states.slice(starts[index], starts[index] + sources.length) })),
  )
  // As they come, one of each network in turn; each later page below.
  const entries = useGrowingInterleave(paged.lists, !status.loading.length)
  const filters = only.length + plan.reduce((count, { network }) => count + countOf(chosenOf(params, network.id)), 0)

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
            {plan
              .filter(({ network }) => network.trendFilters && countOf(chosenOf(params, network.id)))
              .map(({ network }) => (
                <GroupPills
                  key={network.id}
                  groups={groups[network.id]}
                  valuesOf={(group) => params.getAll(groupKey(network, group))}
                  onChange={(group, values) => update((next) => setParamValues(next, groupKey(network, group), values))}
                  mark={<NetworkMark network={network} size={14} />}
                />
              ))}
          </ul>
        )}
        {WITHOUT_TRENDS.length > 0 && !filters && (
          <span className="muted">{t('home.withoutTrends', { count: WITHOUT_TRENDS.length, networks: listNames(WITHOUT_TRENDS) })}</span>
        )}
      </div>
      <FilterTabsDialog
        open={dialog}
        onClose={() => setDialog(false)}
        title={t('home.filterTrends')}
        done={t('home.seeTrends')}
        tabs={filterTabs(groups, params, update)}
        onClear={() => update(clearFilters)}
      />
      <PagedFeed
        entries={entries}
        more={paged.more}
        loading={status.loading}
        failed={status.failed}
        what={t('what.trends')}
        empty={filters ? t('home.noTrendsFiltered') : t('home.noTrends')}
        paths={sourcePaths(sources)}
      />
    </section>
  )
}
