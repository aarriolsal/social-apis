import { useState, type FormEvent } from 'react'
import type { XTrending, XTrendingPlaces } from '@social-apis/x/api-types'
import { useSearchParams } from 'react-router'
import { JsonLinks } from '../../components/JsonLinks'
import { Async } from '../../components/States'
import { useApi } from '../../lib/api'
import { xApi } from './api'
import { useTab, type Tab } from '../../lib/useTab'
import { FeedTimeline } from '../../components/library/ForYou'
import { xEntry } from './feed'

type Period = 'day' | 'week' | 'month'

const PERIODS: Tab<Period>[] = [
  { id: 'day', label: 'Hoy' },
  { id: 'week', label: 'Esta semana' },
  { id: 'month', label: 'Este mes' },
]

// X picks the posts by language (and the region of its speakers).
const TRENDING_LANGUAGES = [
  { id: 'es', label: 'Español' },
  { id: 'en', label: 'Inglés' },
  { id: 'pt', label: 'Portugués' },
  { id: 'fr', label: 'Francés' },
  { id: 'de', label: 'Alemán' },
  { id: 'it', label: 'Italiano' },
  { id: 'ja', label: 'Japonés' },
]

export const XTrendingPage = () => {
  const [period, setPeriod] = useTab(PERIODS)
  const [params, setParams] = useSearchParams()
  const lang = TRENDING_LANGUAGES.some((language) => language.id === params.get('lang')) ? params.get('lang')! : 'es'
  // A country's trends, or the posts trending about a topic (not both: X has no such query).
  const topic = params.get('topic')?.trim() || null
  const place = topic ? null : params.get('place') || null
  const path = xApi.trending(period, lang, { place, topic })
  const trending = useApi<XTrending>(path)
  const places = useApi<XTrendingPlaces>(xApi.trendingPlaces())
  const [draft, setDraft] = useState(topic ?? '')

  const setParam = (key: string, value: string | null) =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true },
    )
  const setLang = (value: string) => setParam('lang', value === 'es' ? null : value)
  const submitTopic = (event: FormEvent) => {
    event.preventDefault()
    setParam('topic', draft.trim() || null)
  }
  const clearTopic = () => {
    setDraft('')
    setParam('topic', null)
  }

  return (
    <>
      <div className="tab-toolbar">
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
        <form className="trending-topic" onSubmit={submitTopic} role="search">
          <input
            type="search"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Tema: fútbol, #Navidad…"
            aria-label="Tema"
          />
          {topic ? (
            <button type="button" className="text-button" onClick={clearTopic}>
              Quitar
            </button>
          ) : (
            <button type="submit" className="text-button" disabled={!draft.trim()}>
              Ver
            </button>
          )}
        </form>
        <label className="trending-language">
          País
          <select value={place ?? ''} onChange={(event) => setParam('place', event.target.value || null)} disabled={Boolean(topic)}>
            <option value="">Según el idioma</option>
            {places.status === 'success' &&
              places.data.places.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.name}
                </option>
              ))}
          </select>
        </label>
        <label className="trending-language">
          Idioma
          <select value={lang} onChange={(event) => setLang(event.target.value)}>
            {TRENDING_LANGUAGES.map((language) => (
              <option key={language.id} value={language.id}>
                {language.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Async state={trending} rows={4}>
        {(data) =>
          data.posts.length ? (
            <FeedTimeline entries={data.posts.map((post) => xEntry(post))} />
          ) : (
            <p className="hint">
              {topic ? `No hay posts en tendencia sobre «${topic}» en este periodo.` : 'X no tiene tendencias para este periodo.'}
            </p>
          )
        }
      </Async>
      <JsonLinks paths={[path]} />
    </>
  )
}
