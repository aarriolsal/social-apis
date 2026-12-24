import type { XTrending, XTrendingCategories, XTrendingPlaces, XTrends } from '@social-apis/x/api-types'
import { useConnected } from '../../lib/accounts'
import { useApi } from '../../lib/api'
import type { TrendPeriod } from '../../lib/periods'
import { source } from '../../lib/sources'
import type { TrendFilterGroup } from '../types'
import { xApi } from './api'
import { xEntry } from './feed'

export const trendingPosts = (data: XTrending) => data.posts.map((post) => xEntry(post))

// X picks the posts by language (and the region of its speakers) when no country is chosen.
export const TRENDING_LANGUAGES = [
  { id: 'es', label: 'Español' },
  { id: 'en', label: 'Inglés' },
  { id: 'pt', label: 'Portugués' },
  { id: 'fr', label: 'Francés' },
  { id: 'de', label: 'Alemán' },
  { id: 'it', label: 'Italiano' },
  { id: 'ja', label: 'Japonés' },
]

// X always picks the posts by a language: x.com's Global Trending is English's (its own
// language) unless another is chosen.
export const GLOBAL_LANGUAGE = 'en'

// The ids of X's filter groups (each one a URL parameter in X's trends page).
export const X_TREND_GROUPS = ['place', 'lang', 'category', 'topic'] as const

// X's Global Trending: its categories (any time), and the topics trending now (its web lists
// them only logged in, so with the account). Each topic's posts are read without it.
export const useXTrendGroups = (chosen: Record<string, string[]> = {}): TrendFilterGroup[] => {
  const place = chosen.place?.[0] ?? null
  const category = chosen.category?.[0] ?? null
  const connected = useConnected('x')
  const categories = useApi<XTrendingCategories>(xApi.trendingCategories())
  const places = useApi<XTrendingPlaces>(xApi.trendingPlaces())
  // The topics of the country and category chosen: they change with them, as in x.com.
  const trends = useApi<XTrends>(connected ? xApi.trends({ place, category }) : null)
  const placeName = places.status === 'success' ? places.data.places.find((item) => item.code === place)?.name : null
  const categoryName = categories.status === 'success' ? categories.data.categories.find((item) => item.id === category)?.name : null
  const topicsNote =
    connected === false
      ? 'Conecta tu cuenta de X en «Cuentas» para elegir entre los temas en tendencia ahora.'
      : trends.status === 'error'
        ? `No se pudieron cargar: ${trends.error.message}`
        : trends.status === 'success'
          ? `Lo que está en tendencia ahora ${placeName ? `en ${placeName}` : 'en todo el mundo'}${categoryName ? `, en ${categoryName}` : ''}: cambian con el país y la categoría.`
          : 'Cargando los temas de ahora…'
  return [
    {
      id: 'place',
      label: 'País',
      multiple: false,
      none: '🌍 Global',
      options: places.status === 'success' ? places.data.places.map((item) => ({ value: item.code, label: item.name })) : [],
      note: 'Un país: lo de allí, en cualquier idioma.',
    },
    {
      id: 'lang',
      label: 'Idioma',
      multiple: false,
      none: 'Inglés',
      options: TRENDING_LANGUAGES.filter((language) => language.id !== GLOBAL_LANGUAGE).map((language) => ({
        value: language.id,
        label: language.label,
      })),
    },
    {
      id: 'category',
      label: 'Categoría',
      multiple: false,
      options: categories.status === 'success' ? categories.data.categories.map((item) => ({ value: item.id, label: item.name })) : [],
    },
    {
      id: 'topic',
      label: 'Temas del momento',
      multiple: true,
      pills: true,
      options: trends.status === 'success' ? trends.data.topics.map((topic) => ({ value: topic, label: topic })) : [],
      note: topicsNote,
    },
  ]
}

// What was chosen, together: the trending posts of each category and of each topic, in
// the country (if one) and language chosen. Only a country or a language: Global Trending
// there. Nothing chosen: the definition's `trends`. Each source goes on with its cursor.
export const xTrendSources = (chosen: Record<string, string[]>, period: TrendPeriod) => {
  if (!Object.values(chosen).some((values) => values.length)) return null
  const lang = chosen.lang?.[0] ?? GLOBAL_LANGUAGE
  const place = chosen.place?.[0] ?? null
  const categories = chosen.category ?? []
  const topics = chosen.topic ?? []
  if (!categories.length && !topics.length) return [trendingSource(period, lang, { place })]
  return [
    // A topic goes with the country, not with a category (X has no such query).
    ...(topics.length ? [] : categories.map((category) => trendingSource(period, lang, { place, category }))),
    ...topics.map((topic) => trendingSource(period, lang, { place, topic })),
  ]
}

// Trending posts, page after page (with the account: X gives no further pages without it).
export const trendingSource = (
  period: TrendPeriod,
  lang: string,
  where: { place?: string | null; topic?: string | null; category?: string | null },
) =>
  source(xApi.trending(period, lang, where), trendingPosts, {
    next: (data: XTrending) => (data.next_cursor ? xApi.trending(period, lang, { ...where, cursor: data.next_cursor }) : null),
  })
