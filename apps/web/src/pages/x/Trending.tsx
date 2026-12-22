import type { XTrending } from '@social-apis/x/api-types'
import { useSearchParams } from 'react-router'
import { JsonLinks } from '../../components/JsonLinks'
import { Async } from '../../components/States'
import { Tabs } from '../../components/Tabs'
import { useApi, xApi } from '../../lib/api'
import { useTab, type Tab } from '../../lib/useTab'
import { PostList } from './PostCard'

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
      <header className="page-header">
        <p className="muted">X / Twitter</p>
        <h1>Tendencias</h1>
        <p className="muted">Los posts que más se mueven en X, como los ve alguien sin sesión.</p>
      </header>
      <div className="trending-controls">
        <Tabs tabs={PERIODS} current={period} onSelect={setPeriod} />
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
        {(data) => <PostList posts={data.posts} empty="X no tiene tendencias para este periodo." />}
      </Async>
      <JsonLinks paths={[path]} />
    </>
  )
}

// The top of today's trends, for the X home page.
export const TrendingPreview = ({ limit = 3 }: { limit?: number }) => {
  const trending = useApi<XTrending>(xApi.trending('day'))
  return (
    <Async state={trending} rows={2}>
      {(data) => <PostList posts={data.posts.slice(0, limit)} empty="X no tiene tendencias ahora mismo." />}
    </Async>
  )
}
