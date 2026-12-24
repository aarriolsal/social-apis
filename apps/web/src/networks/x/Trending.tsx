import { useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router'
import { FilterButton, FilterPill, FilterTabsDialog, GroupChoice } from '../../components/FilterTabs'
import { JsonLinks } from '../../components/JsonLinks'
import { FeedTimeline } from '../../components/library/ForYou'
import { Loading } from '../../components/States'
import { LoadMore } from '../../components/LoadMore'
import { interleave, isLoading, uniqueEntries, usePagedSources } from '../../lib/sources'
import { useTab } from '../../lib/useTab'
import { useConnected } from '../../lib/accounts'
import { TREND_PERIODS } from '../../lib/periods'
import { PeriodChips } from '../../components/PeriodChips'
import { GLOBAL_LANGUAGE, trendingSource, useXTrendGroups, X_TREND_GROUPS, xTrendSources } from './trends'

// X's trends: Global Trending of the period, filtered as in the home page's «Tendencias»
// (country, language, category, topics) but with X's groups only, each one ?<group>=value.
export const XTrendingPage = () => {
  const [period, setPeriod] = useTab(TREND_PERIODS)
  // With the account, the topics are chosen in «Filtrar»; without it, typed in.
  const connected = useConnected('x')
  const [params, setParams] = useSearchParams()
  const chosen: Record<string, string[]> = {}
  for (const id of X_TREND_GROUPS) if (params.getAll(id).length) chosen[id] = params.getAll(id)
  const groups = useXTrendGroups(chosen)
  const [dialog, setDialog] = useState(false)
  const [draft, setDraft] = useState('')

  const update = (change: (next: URLSearchParams) => void) =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        change(next)
        return next
      },
      { replace: true },
    )
  const setValues = (key: string, values: string[]) =>
    update((next) => {
      next.delete(key)
      for (const value of values) next.append(key, value)
    })

  const count = Object.values(chosen).reduce((sum, values) => sum + values.length, 0)
  const sources = xTrendSources(chosen, period) ?? [trendingSource(period, GLOBAL_LANGUAGE, {})]
  const paged = usePagedSources(sources)
  const states = paged.states
  const entries = uniqueEntries(interleave(paged.lists))
  const failed = states.find((state) => state.status === 'error')

  // A topic typed in: one more of the topics (X finds the posts trending about any text).
  const addTopic = (event: FormEvent) => {
    event.preventDefault()
    const topic = draft.trim()
    if (!topic) return
    if (!params.getAll('topic').includes(topic)) update((next) => next.append('topic', topic))
    setDraft('')
  }

  return (
    <>
      <div className="tab-toolbar">
        <div className="trending-controls">
          <PeriodChips period={period} onSelect={setPeriod} />
          <FilterButton count={count} onClick={() => setDialog(true)} />
          {connected === false && (
            <form className="trending-topic" onSubmit={addTopic} role="search">
              <input
                type="search"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="Tema: fútbol, #Navidad…"
                aria-label="Tema"
              />
              <button type="submit" className="text-button" disabled={!draft.trim()}>
                Ver
              </button>
            </form>
          )}
        </div>
        {count > 0 && (
          <ul className="trend-filter-pills">
            {groups
              .filter((group) => group.pills)
              .flatMap((group) =>
                params.getAll(group.id).map((value) => (
                  <FilterPill
                    key={`${group.id}:${value}`}
                    onRemove={() =>
                      setValues(
                        group.id,
                        params.getAll(group.id).filter((item) => item !== value),
                      )
                    }
                  >
                    {group.options.find((option) => option.value === value)?.label ?? value}
                  </FilterPill>
                )),
              )}
          </ul>
        )}
      </div>
      <FilterTabsDialog
        open={dialog}
        onClose={() => setDialog(false)}
        title="Filtrar tendencias de X"
        done="Ver tendencias"
        tabs={groups.map((group) => ({
          id: group.id,
          label: group.label,
          count: params.getAll(group.id).length,
          note: `${group.note ? `${group.note} ` : ''}Sin elegir nada: Global Trending, lo más popular en X.`,
          content: <GroupChoice group={group} values={params.getAll(group.id)} onChange={(values) => setValues(group.id, values)} />,
        }))}
        onClear={() =>
          update((next) => {
            for (const group of groups) next.delete(group.id)
          })
        }
      />

      {entries.length > 0 && (
        <FeedTimeline
          entries={entries}
          footer={
            states.some(isLoading) ? (
              <p className="muted load-more">Cargando…</p>
            ) : (
              <LoadMore hasMore={paged.hasMore} loading={paged.loading} error={paged.error} onLoad={() => void paged.loadMore()} />
            )
          }
        />
      )}
      {states.some(isLoading) && !entries.length && <Loading rows={4} />}
      {failed?.status === 'error' && <p className="muted feed-failed">No se pudieron cargar las tendencias: {failed.error.message}.</p>}
      {!states.some(isLoading) && !entries.length && !failed && (
        <p className="hint">
          {count ? 'No hay posts en tendencia con estos filtros en este periodo.' : 'X no tiene tendencias para este periodo.'}
        </p>
      )}
      <JsonLinks paths={sources.flatMap((item) => (item && 'path' in item ? [item.path] : []))} />
    </>
  )
}
