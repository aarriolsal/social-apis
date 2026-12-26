// X's endpoints for what's trending (part of xApi, api.ts).
import { isConnected } from '@social-apis/accounts'
import { endpoint, param } from '@social-apis/core/server'
import { fetchTrendingWithAccount, fetchTrendsWithAccount } from './accountTrends'
import { fetchTrending, fetchTrendingTopic, TRENDING_LANGUAGES, TRENDING_PERIODS } from './fetch'
import { mapTrending, mapTrendingCategories, mapTrendingPlaces, mapTrends } from './mapTrending'
import { TRENDING_CATEGORIES } from './categories'
import { TRENDING_PLACES } from './places'
import { xPost } from './store'
import { LONG_CURSOR_PATTERN } from './apiParams'
import type { Endpoint } from '@social-apis/core/server'

export const TREND_ENDPOINTS: Endpoint[] = [
  // ---------------------------------------------------------------- trends
  endpoint({
    path: '/trending',
    group: 'Tendencias',
    summary:
      'Posts en tendencia del último día, semana o mes, para un idioma (y su región), un país, una categoría o un tema. Con cuenta, de 20 en 20 con next_cursor y país + tema juntos; sin ella, unos 20 y nada más',
    params: {
      period: param.oneOf(TRENDING_PERIODS, 'day', 'Periodo'),
      lang: param.oneOf(TRENDING_LANGUAGES, 'es', 'Idioma (elige también la región)'),
      place: param.optional('País (código de /trending/places): sus tendencias', 'ES', { pattern: /^[A-Za-z]{2}$/ }),
      topic: param.optional('Tema: posts en tendencia sobre esa palabra o #tag (los de ahora, en /trends)', '', { max: 100 }),
      category: param.optional('Categoría de Global Trending (id de /trending/categories)', '', { pattern: /^g\d{1,25}$/ }),
      cursor: param.optional('next_cursor de la página anterior (con cuenta)', '', { pattern: LONG_CURSOR_PATTERN, max: 8000 }),
    },
    check: ({ place, topic, category, cursor }) => {
      if (place && !TRENDING_PLACES.some((item) => item.code === place.toUpperCase())) return 'Invalid place: see /trending/places'
      if (category && !TRENDING_CATEGORIES.some((item) => item.id === category)) return 'Invalid category: see /trending/categories'
      if (topic && category) return 'Use topic without category'
      // Logged out there are no further pages (and a topic's query has no place: it's left out).
      return cursor && !isConnected('x') ? 'More pages need the X account' : null
    },
    // With the account: pages with a cursor (and a topic in a country); without it, the visitor's.
    load: ({ period, lang, place, topic, category, cursor }) => {
      const where = { place: place?.toUpperCase() || undefined, category: category || undefined }
      if (isConnected('x'))
        return fetchTrendingWithAccount({ period, language: lang, ...where, topic: topic || undefined, cursor: cursor || undefined })
      return topic ? fetchTrendingTopic({ period, language: lang, topic }) : fetchTrending({ period, language: lang, ...where })
    },
    map: (data, { period, lang, place, topic, category }) =>
      mapTrending({
        period,
        language: lang,
        place: (topic && !isConnected('x') ? null : place?.toUpperCase()) ?? null,
        topic,
        category: category || null,
        data,
      }),
    notFound: 'Nothing trending',
    // What was trending, and where: the Archive can find it by that.
    store: (page) => ({
      posts: page.posts.map(xPost),
      source: {
        kind: 'trend',
        key: page.topic
          ? `topic:${page.topic}`
          : [page.place ? `place:${page.place}` : `lang:${page.language}`, page.category ? `category:${page.category}` : null]
              .filter(Boolean)
              .join(' '),
      },
    }),
  }),
  endpoint({
    path: '/trends',
    group: 'Tendencias',
    summary:
      'Con cuenta: los temas en tendencia ahora en Global Trending, de todo el mundo o de un país y categoría (sus posts, con /trending?topic=)',
    params: {
      place: param.optional('País (código de /trending/places): sus temas', 'ES', { pattern: /^[A-Za-z]{2}$/ }),
      category: param.optional('Categoría (id de /trending/categories): sus temas', '', { pattern: /^g\d{1,25}$/ }),
    },
    check: ({ place, category }) => {
      if (place && !TRENDING_PLACES.some((item) => item.code === place.toUpperCase())) return 'Invalid place: see /trending/places'
      return category && !TRENDING_CATEGORIES.some((item) => item.id === category) ? 'Invalid category: see /trending/categories' : null
    },
    load: ({ place, category }) => fetchTrendsWithAccount({ place: place?.toUpperCase() || undefined, category: category || undefined }),
    map: mapTrends,
    notFound: 'Nothing trending',
  }),
  endpoint({
    path: '/trending/categories',
    group: 'Tendencias',
    summary: 'Las 24 categorías de Global Trending, con su id para ?category=',
    params: {},
    load: async () => mapTrendingCategories(),
  }),
  endpoint({
    path: '/trending/places',
    group: 'Tendencias',
    summary: 'Los 68 países con tendencias propias, con su código para ?place=',
    params: { lang: param.oneOf(TRENDING_LANGUAGES, 'es', 'Idioma de los nombres') },
    load: async ({ lang }) => mapTrendingPlaces(lang),
  }),
]
