import { useState, type FormEvent } from 'react'
import { FilterButton, FilterTabsDialog, GroupChoice, GroupPills } from '../../components/FilterTabs'
import { PagedFeed } from '../../components/library/PagedFeed'
import { setParamValues } from '../../lib/filters'
import { sourcePaths, summarizeStates, useGrowingInterleave, usePagedSources } from '../../lib/sources'
import { useTab } from '../../lib/useTab'
import { useUpdateParams } from '../../lib/useUpdateParams'
import { useConnected } from '../../lib/accounts'
import { TREND_PERIODS } from '../../lib/periods'
import { PeriodChips } from '../../components/PeriodChips'
import { NETWORK } from './shared'
import { GLOBAL_LANGUAGE, trendingSource, useXTrendGroups, X_TREND_GROUPS, xTrendSources } from './trends'
import { t } from '../../lib/i18n'

// Who the messages name (a network doesn't import the list of networks).
const X = { id: NETWORK, name: 'X' }

// Without the account the topics can't be listed: they're typed in.
const TopicForm = ({ onAdd }: { onAdd: (topic: string) => void }) => {
  const [draft, setDraft] = useState('')
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const topic = draft.trim()
    if (!topic) return
    onAdd(topic)
    setDraft('')
  }
  return (
    <form className="trending-topic" onSubmit={submit} role="search">
      <input
        type="search"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        placeholder={t('x.topicPlaceholder')}
        aria-label={t('x.topic')}
      />
      <button type="submit" className="text-button" disabled={!draft.trim()}>
        {t('x.see')}
      </button>
    </form>
  )
}

// X's trends: Global Trending of the period, filtered as in the home page's «Tendencias»
// (country, language, category, topics) but with X's groups only, each one ?<group>=value.
export const XTrendingPage = () => {
  const [period, setPeriod] = useTab(TREND_PERIODS)
  // With the account, the topics are chosen in «Filtrar»; without it, typed in.
  const connected = useConnected('x')
  const [params, update] = useUpdateParams()
  const chosen: Record<string, string[]> = {}
  for (const id of X_TREND_GROUPS) if (params.getAll(id).length) chosen[id] = params.getAll(id)
  const groups = useXTrendGroups(chosen)
  const [dialog, setDialog] = useState(false)

  const setValues = (key: string, values: string[]) => update((next) => setParamValues(next, key, values))

  const count = Object.values(chosen).reduce((sum, values) => sum + values.length, 0)
  const sources = xTrendSources(chosen, period) ?? [trendingSource(period, GLOBAL_LANGUAGE, {})]
  const paged = usePagedSources(sources)
  const status = summarizeStates([{ network: X, states: paged.states }])
  // As they come, one of each topic in turn; each later page below.
  const entries = useGrowingInterleave(paged.lists, !status.loading.length)

  // A topic typed in: one more of the topics (X finds the posts trending about any text).
  const addTopic = (topic: string) => {
    if (!params.getAll('topic').includes(topic)) update((next) => next.append('topic', topic))
  }

  return (
    <>
      <div className="tab-toolbar">
        <div className="trending-controls">
          <PeriodChips period={period} onSelect={setPeriod} />
          <FilterButton count={count} onClick={() => setDialog(true)} />
          {connected === false && <TopicForm onAdd={addTopic} />}
        </div>
        {count > 0 && (
          <ul className="trend-filter-pills">
            <GroupPills
              groups={groups}
              valuesOf={(group) => params.getAll(group.id)}
              onChange={(group, values) => setValues(group.id, values)}
            />
          </ul>
        )}
      </div>
      <FilterTabsDialog
        open={dialog}
        onClose={() => setDialog(false)}
        title={t('x.filterTrends')}
        done={t('home.seeTrends')}
        tabs={groups.map((group) => ({
          id: group.id,
          label: group.label,
          count: params.getAll(group.id).length,
          note: `${group.note ? `${group.note} ` : ''}${t('x.unfilteredNote')}`,
          content: <GroupChoice group={group} values={params.getAll(group.id)} onChange={(values) => setValues(group.id, values)} />,
        }))}
        onClear={() =>
          update((next) => {
            for (const group of groups) next.delete(group.id)
          })
        }
      />

      <PagedFeed
        entries={entries}
        more={paged.more}
        loading={status.loading}
        failed={status.failed}
        what={t('what.trends')}
        empty={count ? t('x.noTrendingFiltered') : t('x.noTrending')}
        paths={sourcePaths(sources)}
      />
    </>
  )
}
