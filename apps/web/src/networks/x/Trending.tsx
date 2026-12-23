import { useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router'
import { FilterButton, FilterPill, FilterTabsDialog, GroupChoice } from '../../components/FilterTabs'
import { JsonLinks } from '../../components/JsonLinks'
import { FeedTimeline } from '../../components/library/ForYou'
import { Loading } from '../../components/States'
import { interleave, isLoading, source, useSources } from '../../lib/sources'
import { useTab, type Tab } from '../../lib/useTab'
import { xApi } from './api'
import { GLOBAL_LANGUAGE, trendingPosts, useXTrendGroups, xTrendSources } from './trends'

type Period = 'day' | 'week' | 'month'

const PERIODS: Tab<Period>[] = [
  { id: 'day', label: 'Hoy' },
  { id: 'week', label: 'Esta semana' },
  { id: 'month', label: 'Este mes' },
]

// X's trends: Global Trending of the period, filtered as in the home page's «Tendencias»
// (country, language, category, topics) but with X's groups only, each one ?<group>=value.
export const XTrendingPage = () => {
  const [period, setPeriod] = useTab(PERIODS)
  const [params, setParams] = useSearchParams()
  const groups = useXTrendGroups()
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

  const chosen: Record<string, string[]> = {}
  for (const group of groups) if (params.getAll(group.id).length) chosen[group.id] = params.getAll(group.id)
  const count = Object.values(chosen).reduce((sum, values) => sum + values.length, 0)
  const sources = xTrendSources(chosen, period) ?? [source(xApi.trending(period, GLOBAL_LANGUAGE), trendingPosts)]
  const states = useSources(sources)
  const entries = interleave(states.map((state) => (state.status === 'success' ? state.data : [])))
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
          <div className="chips" role="tablist" aria-label="Periodo">
            {PERIODS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={period === item.id}
                className={period === item.id ? 'chip active' : 'chip'}
                onClick={() => setPeriod(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <FilterButton count={count} onClick={() => setDialog(true)} />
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

      {entries.length > 0 && <FeedTimeline entries={entries} />}
      {states.some(isLoading) && (entries.length ? <p className="muted load-more">Cargando…</p> : <Loading rows={4} />)}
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
