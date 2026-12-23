import type { XTrending, XTrendingCategories, XTrends } from '@social-apis/x/api-types'
import { useConnected } from '../../lib/accounts'
import { useApi } from '../../lib/api'
import { source } from '../../lib/sources'
import type { TrendFilterGroup } from '../types'
import { xApi } from './api'
import { xEntry } from './feed'

export const trendingPosts = (data: XTrending) => data.posts.map((post) => xEntry(post))

// X's Global Trending: its categories (any time), and the topics trending now (its web lists
// them only logged in, so with the account). Each topic's posts are read without it.
export const useXTrendGroups = (): TrendFilterGroup[] => {
  const connected = useConnected('x')
  const categories = useApi<XTrendingCategories>(xApi.trendingCategories())
  const trends = useApi<XTrends>(connected ? xApi.trends() : null)
  const topicsNote =
    connected === false
      ? 'Conecta tu cuenta de X en «Cuentas» para elegir entre los temas en tendencia ahora.'
      : trends.status === 'error'
        ? `No se pudieron cargar: ${trends.error.message}`
        : trends.status === 'success'
          ? undefined
          : 'Cargando los temas de ahora…'
  return [
    {
      id: 'category',
      label: 'Categoría',
      multiple: false,
      options: categories.status === 'success' ? categories.data.categories.map((item) => ({ value: item.id, label: item.name })) : [],
    },
    {
      id: 'topic',
      label: 'Temas en tendencia ahora',
      multiple: true,
      options: trends.status === 'success' ? trends.data.topics.map((topic) => ({ value: topic, label: topic })) : [],
      note: topicsNote,
    },
  ]
}

// What was chosen, together: the trending posts of each topic and of the category. Nothing
// chosen: Global Trending's (the definition's `trends`).
export const xTrendSources = (chosen: Record<string, string[]>) => {
  const sources = [
    ...(chosen.category ?? []).map((category) => source(xApi.trending('day', 'es', { category }), trendingPosts)),
    ...(chosen.topic ?? []).map((topic) => source(xApi.trending('day', 'es', { topic }), trendingPosts)),
  ]
  return sources.length ? sources : null
}
