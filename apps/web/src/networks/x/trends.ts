import type { XTrending, XTrendingCategories, XTrendingPlaces, XTrends } from '@social-apis/x/api-types'
import { useConnected } from '../../lib/accounts'
import { useApi } from '../../lib/api'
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

// X's Global Trending: its categories (any time), and the topics trending now (its web lists
// them only logged in, so with the account). Each topic's posts are read without it.
export const useXTrendGroups = (): TrendFilterGroup[] => {
  const connected = useConnected('x')
  const categories = useApi<XTrendingCategories>(xApi.trendingCategories())
  const places = useApi<XTrendingPlaces>(xApi.trendingPlaces())
  const trends = useApi<XTrends>(connected ? xApi.trends() : null)
  const topicsNote =
    connected === false
      ? 'Conecta tu cuenta de X en «Cuentas» para elegir entre los temas en tendencia ahora.'
      : trends.status === 'error'
        ? `No se pudieron cargar: ${trends.error.message}`
        : trends.status === 'success'
          ? 'Lo que está en tendencia ahora en todo el mundo (X no da los temas por país).'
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

// What was chosen, together: the trending posts of each category (in the country, if one)
// and of each topic (X has them only worldwide), in the language chosen. Only a country or a
// language: Global Trending there. Nothing chosen: the definition's `trends`.
export const xTrendSources = (chosen: Record<string, string[]>, period: 'day' | 'week' | 'month' = 'day') => {
  if (!Object.values(chosen).some((values) => values.length)) return null
  const lang = chosen.lang?.[0] ?? GLOBAL_LANGUAGE
  const place = chosen.place?.[0] ?? null
  const categories = chosen.category ?? []
  const topics = chosen.topic ?? []
  if (!categories.length && !topics.length) return [source(xApi.trending(period, lang, { place }), trendingPosts)]
  return [
    ...categories.map((category) => source(xApi.trending(period, lang, { place, category }), trendingPosts)),
    ...topics.map((topic) => source(xApi.trending(period, lang, { topic }), trendingPosts)),
  ]
}
