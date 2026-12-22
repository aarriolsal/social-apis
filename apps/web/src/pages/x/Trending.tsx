import type { XTrending } from '@social-apis/x/api-types'
import { useSearchParams } from 'react-router'
import { JsonLinks } from '../../components/JsonLinks'
import { Async } from '../../components/States'
import { useApi, xApi } from '../../lib/api'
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
  const path = xApi.trending(period, lang)
  const trending = useApi<XTrending>(path)

  const setLang = (value: string) =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        if (value === 'es') next.delete('lang')
        else next.set('lang', value)
        return next
      },
      { replace: true },
    )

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
            <p className="hint">X no tiene tendencias para este periodo.</p>
          )
        }
      </Async>
      <JsonLinks paths={[path]} />
    </>
  )
}
