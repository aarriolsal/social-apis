import type { XTrending, XTrendingCategories, XTrendingPlaces, XTrends } from '@social-apis/x/apiTypes'
import { useConnected } from '../../lib/accounts'
import { useApi, type ApiState } from '../../lib/api'
import { languageName } from '../../lib/media'
import type { TrendPeriod } from '../../lib/periods'
import { source } from '../../lib/sources'
import type { TrendFilterGroup } from '../types'
import { xApi } from './api'
import { xEntry } from './feed'
import { t } from '../../lib/i18n'

export const trendingPosts = (data: XTrending) => data.posts.map((post) => xEntry(post))

// X picks the posts by language (and the region of its speakers) when no country is chosen.
export const TRENDING_LANGUAGES = ['es', 'en', 'pt', 'fr', 'de', 'it', 'ja'].map((id) => {
  // In the app's language, capitalised as a menu option.
  const name = languageName(id)
  return { id, label: name.slice(0, 1).toUpperCase() + name.slice(1) }
})

// X always picks the posts by a language: x.com's Global Trending is English's (its own
// language) unless another is chosen.
export const GLOBAL_LANGUAGE = 'en'

// The ids of X's filter groups (each one a URL parameter in X's trends page).
export const X_TREND_GROUPS = ['place', 'lang', 'category', 'topic'] as const

// A group's options, once its list has come (none until then).
const optionsOf = <T>(state: ApiState<T>, options: (data: T) => { value: string; label: string }[]) =>
  state.status === 'success' ? options(state.data) : []

// What the list of topics says: connect for it, it failed, where and of what it is, or loading.
export const topicsNoteOf = ({
  connected,
  trends,
  placeName,
  categoryName,
}: {
  connected: boolean | null | undefined
  trends: ApiState<XTrends>
  placeName?: string | null
  categoryName?: string | null
}) => {
  if (connected === false) return t('x.connectForTopics')
  if (trends.status === 'error') return t('comments.failed', { error: trends.error.message })
  if (trends.status !== 'success') return t('x.loadingTopics')
  return t('x.trendingNow', {
    where: placeName ? t('x.inPlace', { place: placeName }) : t('x.worldwide'),
    category: categoryName ? t('x.inCategory', { category: categoryName }) : '',
  })
}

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
  const topicsNote = topicsNoteOf({
    connected,
    trends,
    placeName: places.status === 'success' ? places.data.places.find((item) => item.code === place)?.name : null,
    categoryName: categories.status === 'success' ? categories.data.categories.find((item) => item.id === category)?.name : null,
  })
  return [
    {
      id: 'place',
      label: t('x.country'),
      multiple: false,
      none: t('x.global'),
      options: optionsOf(places, (data) => data.places.map((item) => ({ value: item.code, label: item.name }))),
      note: t('x.countryNote'),
    },
    {
      id: 'lang',
      label: t('x.language'),
      multiple: false,
      none: TRENDING_LANGUAGES.find((item) => item.id === GLOBAL_LANGUAGE)?.label ?? t('x.global'),
      options: TRENDING_LANGUAGES.filter((language) => language.id !== GLOBAL_LANGUAGE).map((language) => ({
        value: language.id,
        label: language.label,
      })),
    },
    {
      id: 'category',
      label: t('x.category'),
      multiple: false,
      options: optionsOf(categories, (data) => data.categories.map((item) => ({ value: item.id, label: item.name }))),
    },
    {
      id: 'topic',
      label: t('x.topicsNow'),
      multiple: true,
      pills: true,
      options: optionsOf(trends, (data) => data.topics.map((topic) => ({ value: topic, label: topic }))),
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
