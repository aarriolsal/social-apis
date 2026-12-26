// X's endpoints (mounted under /api/x): each one with its parameters, how it loads X's
// data and how it maps it. Also the catalog of GET /api/x.

import { isConnected } from '@social-apis/accounts'
import { defineApi, endpoint, param } from '@social-apis/core/server'
import { searchSuggestionsWithAccount, searchWithAccount, SEARCH_TYPES } from './accountSearch'
import { fetchProfileTabWithAccount, PROFILE_TABS } from './accountProfile'
import { fetchHomeWithAccount, HOME_FEEDS } from './accountHome'
import { fetchRepliesWithAccount, REPLY_SORTS } from './accountReplies'
import { fetchTrendingWithAccount, fetchTrendsWithAccount } from './accountTrends'
import {
  BROADCAST_ID_PATTERN,
  CURSOR_PATTERN,
  fetchArticle,
  fetchBroadcast,
  fetchCommunity,
  fetchCommunityMedia,
  fetchCommunityPosts,
  fetchNbaGames,
  fetchNflGames,
  fetchNflStandings,
  fetchSpace,
  fetchTrending,
  fetchTrendingTopic,
  fetchTweet,
  fetchUser,
  fetchUserHighlights,
  fetchUserPosts,
  ID_PATTERN,
  POST_SORTS,
  TRENDING_LANGUAGES,
  TRENDING_PERIODS,
  USERNAME_PATTERN,
} from './fetch'
import {
  findTimeline,
  mapCommunity,
  mapCommunityMedia,
  mapCommunityPosts,
  mapSearch,
  mapSearchSuggestions,
  mapSearchUsers,
  mapTrending,
  mapTrendingPlaces,
  mapSubtitleTracks,
  mapTweetPage,
  mapUser,
  mapUserHighlights,
  mapUserPosts,
  mapProfileTab,
  mapHome,
  mapPostReplies,
  mapTrends,
  mapTrendingCategories,
} from './map'
import { mapArticle } from './mapArticle'
import { mapBroadcast, mapSpace } from './mapLive'
import { mapNbaGames, mapNflGames, mapNflStandings } from './mapSports'
import { TRENDING_CATEGORIES } from './categories'
import { TRENDING_PLACES } from './places'
import { searchUsers } from './search'
import { fetchSubtitles, fetchSubtitleTracks } from './subtitles'
import { xPost, xProfile } from './store'

const username = param.path('Nombre de usuario, sin @', 'NASA', { pattern: USERNAME_PATTERN })
const mediaIndex = param.int(0, 3, 0, 'Qué vídeo del post (0: el primero)')
const subtitleLanguage = param.path('Idioma, como viene en /posts/:id/subtitles (p. ej. en)', 'en', {
  pattern: /^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/,
})
const postId = (example: string, description = 'ID de /status/<id>') => param.path(description, example, { pattern: ID_PATTERN })
const communityId = param.path('ID de /i/communities/<id>', '1493446837214187523', { pattern: ID_PATTERN })

// A community's posts only make sense if it exists (an unknown id gives an empty timeline).
const ifCommunity = async <T>(id: string, load: () => Promise<T>) => ((await fetchCommunity({ id })) ? load() : null)

const regions = new Intl.DisplayNames('es', { type: 'region' })
const languages = new Intl.DisplayNames('es', { type: 'language' })
const placeName = (code: string) => regions.of(code.toUpperCase()) ?? code
const languageName = (code: string) => {
  const name = languages.of(code) ?? code
  return name[0].toUpperCase() + name.slice(1)
}
const PERIOD_OPTIONS = [
  { value: 'day', label: 'Hoy' },
  { value: 'week', label: 'Semana' },
  { value: 'month', label: 'Mes' },
]

// Cursors of logged-in timelines, which grow with each page (Global Trending's ~300 characters a page).
const LONG_CURSOR_PATTERN = /^[A-Za-z0-9+/=_-]{1,8000}$/

export const xApi = defineApi({
  id: 'x',
  port: 3103,
  mediaHosts: ['twimg.com'],
  // What the background jobs ask to keep a followed profile or community up to date.
  refresh: {
    profile: (key) => [`/users/${encodeURIComponent(key)}`, `/users/${encodeURIComponent(key)}/posts`],
    community: (key) => [`/communities/${encodeURIComponent(key)}/posts`],
  },
  postPath: ({ id }) => `/posts/${encodeURIComponent(id)}`,
  // Trends on a schedule, and the search (with the account: only in the topics that choose it).
  collect: {
    search: {
      group: 'search',
      label: 'Búsqueda',
      account: true,
      params: [{ name: 'q', label: 'Buscar', placeholder: 'Palabras o #tag' }],
      paths: ({ q }) => [`/search?q=${encodeURIComponent(q)}&type=latest`],
      title: ({ q }) => q,
    },
    trending: {
      group: 'trend',
      label: 'Tendencias',
      params: [
        {
          name: 'place',
          label: 'País',
          options: [
            { value: '', label: 'Por idioma' },
            ...TRENDING_PLACES.map((place) => ({ value: place.code, label: placeName(place.code) })),
          ].sort((a, b) => (a.value ? 1 : 0) - (b.value ? 1 : 0) || a.label.localeCompare(b.label, 'es')),
          default: 'ES',
        },
        {
          name: 'lang',
          label: 'Idioma',
          options: TRENDING_LANGUAGES.map((lang) => ({ value: lang, label: languageName(lang) })),
          default: 'es',
        },
        { name: 'period', label: 'Periodo', options: PERIOD_OPTIONS, default: 'day' },
      ],
      paths: ({ place, lang, period }) => [
        `/trending?period=${period || 'day'}&lang=${lang || 'es'}${place ? `&place=${encodeURIComponent(place)}` : ''}`,
      ],
      title: ({ place, lang, period }) =>
        `${place ? placeName(place) : languageName(lang || 'es')} · ${PERIOD_OPTIONS.find((item) => item.value === (period || 'day'))?.label}`,
    },
  },
  endpoints: [
    // ---------------------------------------------------------------- profiles
    endpoint({
      path: '/users/:username',
      group: 'Perfiles',
      summary: 'Perfil: bio, web, seguidores, nº de posts, fecha de alta',
      params: { username },
      load: fetchUser,
      map: mapUser,
      notFound: 'User not found',
      store: (profile) => ({ profiles: [xProfile(profile)] }),
    }),
    endpoint({
      path: '/users/:username/posts',
      group: 'Perfiles',
      summary: 'Los 5 últimos posts originales o los 5 con más likes, y el fijado',
      params: { username, sort: param.oneOf(POST_SORTS, 'recent', 'recent (últimos) o top (más likes)') },
      load: fetchUserPosts,
      map: (data, { username, sort }) => mapUserPosts({ username, sort, data }),
      notFound: 'User not found',
      store: (page) => ({ posts: [...(page.pinned ? [page.pinned] : []), ...page.posts].map(xPost) }),
    }),
    endpoint({
      path: '/users/:username/timeline',
      group: 'Perfiles',
      summary:
        'Con cuenta: una pestaña de su perfil (posts, respuestas, reposts o multimedia), de 20 en 20 (sin cuenta X da solo sus 5 últimos posts)',
      params: {
        username,
        tab: param.oneOf(PROFILE_TABS, 'posts', 'posts, replies (respuestas), reposts o media (multimedia)'),
        cursor: param.optional('next_cursor de la página anterior', '', { pattern: LONG_CURSOR_PATTERN, max: 8000 }),
      },
      load: ({ username, tab, cursor }) => fetchProfileTabWithAccount({ username, tab, cursor: cursor || undefined }),
      map: (data, { username, tab, cursor }) => mapProfileTab({ username, tab, cursor: cursor || null, data }),
      notFound: 'User not found',
      // A profile's reposts are by others: kept as that profile's (its source), so «Para ti»
      // shows them with whoever follows it.
      store: (found, { username, tab }) => ({
        posts: [...(found.pinned ? [found.pinned] : []), ...found.posts].map(xPost),
        ...(tab === 'reposts' ? { source: { kind: 'profile', key: username } } : {}),
      }),
    }),
    endpoint({
      path: '/home',
      group: 'Inicio',
      summary: 'Con cuenta: su inicio de x.com, «Para ti» (lo que X le recomienda) o «Siguiendo», de 20 en 20 y sin anuncios',
      params: {
        feed: param.oneOf(HOME_FEEDS, 'for-you', 'for-you (Para ti) o following (Siguiendo)'),
        cursor: param.optional('next_cursor de la página anterior', '', { pattern: LONG_CURSOR_PATTERN, max: 8000 }),
      },
      load: ({ feed, cursor }) => fetchHomeWithAccount({ feed, cursor: cursor || undefined }),
      map: (data, { feed }) => mapHome({ feed, data }),
      store: (page) => ({ posts: page.posts.map(xPost) }),
    }),
    endpoint({
      path: '/users/:username/highlights',
      group: 'Perfiles',
      summary: 'Posts destacados del perfil, de 20 en 20 (la web pide login para esta pestaña, la API no)',
      params: { username, cursor: param.optional('next_cursor de la página anterior', '', { pattern: CURSOR_PATTERN, max: 500 }) },
      // An unknown user (or a bad cursor) has no timeline.
      load: async ({ username, cursor }) => {
        const data = await fetchUserHighlights({ username, cursor: cursor ?? undefined })
        return data && findTimeline(data) ? data : null
      },
      map: (data, { username }) => mapUserHighlights({ username, data }),
      notFound: 'User not found',
      store: (page) => ({ posts: page.posts.map(xPost) }),
    }),
    endpoint({
      path: '/search/users',
      group: 'Perfiles',
      summary: 'Perfiles cuyo @nombre es lo escrito (sin sesión X no tiene buscador)',
      params: { q: param.query('@nombre o nombre', 'midudev') },
      load: ({ q }) => searchUsers({ query: q }),
      map: (users, { q }) => mapSearchUsers({ query: q, users }),
      store: (found) => ({ profiles: found.profiles.map(xProfile) }),
    }),

    // ---------------------------------------------------------------- search
    endpoint({
      path: '/search',
      group: 'Búsqueda (con cuenta)',
      summary: 'Buscar posts o personas en X. Necesita una cuenta de X conectada en «Cuentas»',
      params: {
        q: param.query('Texto, #hashtag, from:usuario… (la sintaxis de X)', 'inteligencia artificial'),
        type: param.oneOf(SEARCH_TYPES, 'top', 'Qué buscar'),
        cursor: param.optional('next_cursor de la página anterior', '', { pattern: LONG_CURSOR_PATTERN, max: 8000 }),
      },
      load: ({ q, type, cursor }) => searchWithAccount({ query: q, type, cursor: cursor ?? undefined }),
      map: (data, { q, type }) => mapSearch({ query: q, type, data }),
      store: (found) => ({ posts: found.posts.map(xPost), profiles: found.users.map(xProfile) }),
    }),
    endpoint({
      path: '/search/suggestions',
      group: 'Búsqueda (con cuenta)',
      summary: 'Lo que sugiere el buscador de x.com mientras escribes: búsquedas y perfiles. Necesita una cuenta de X',
      params: { q: param.query('Lo escrito hasta ahora', 'navid', { max: 100 }) },
      load: ({ q }) => searchSuggestionsWithAccount({ query: q }),
      map: (data, { q }) => mapSearchSuggestions({ query: q, data }),
    }),

    // ---------------------------------------------------------------- posts
    endpoint({
      path: '/posts/:id',
      group: 'Posts',
      summary: 'Un post con métricas, multimedia, cita, a qué responde y algunas respuestas',
      params: { id: postId('1585341984679469056') },
      load: fetchTweet,
      map: mapTweetPage,
      notFound: 'Post not found',
      store: (page) => ({ posts: [page, ...page.parents, ...page.reply_list].map(xPost) }),
    }),
    endpoint({
      path: '/posts/:id/subtitles',
      group: 'Posts',
      summary: 'Los idiomas de los subtítulos de un vídeo del post (muchos los genera X): de su lista HLS',
      params: { id: postId('2136315595142336512'), media: mediaIndex },
      load: fetchSubtitleTracks,
      map: (tracks, { id, media }) => mapSubtitleTracks({ id, media, tracks }),
      notFound: 'Video not found',
    }),
    endpoint({
      path: '/posts/:id/subtitles/:language',
      group: 'Posts',
      summary: 'Los subtítulos de un vídeo del post en un idioma, en un solo WebVTT para un <track> (X los da a trozos)',
      params: { id: postId('2136315595142336512'), language: subtitleLanguage, media: mediaIndex },
      handle: async ({ id, language, media }, context) => {
        const text = await fetchSubtitles({ id, language, media })
        if (text === null) return context.json({ error: 'Subtitles not found' }, 404)
        return new Response(text, { headers: { 'content-type': 'text/vtt; charset=utf-8', 'cache-control': 'private, max-age=3600' } })
      },
    }),
    endpoint({
      path: '/posts/:id/replies',
      group: 'Posts',
      summary: 'Con cuenta: todas sus respuestas, de página en página y en el orden elegido (sin cuenta X enseña solo unas pocas)',
      params: {
        id: postId('2135829560469991617'),
        sort: param.oneOf(REPLY_SORTS, 'relevance', 'relevance (relevantes), recent (recientes) o likes (más gustadas)'),
        cursor: param.optional('next_cursor de la página anterior', '', { pattern: LONG_CURSOR_PATTERN, max: 8000 }),
      },
      load: ({ id, sort, cursor }) => fetchRepliesWithAccount({ id, sort, cursor: cursor || undefined }),
      map: (data, { id, sort }) => mapPostReplies({ id, sort, data }),
      notFound: 'Post not found',
      store: (found) => ({ posts: found.posts.map(xPost) }),
    }),
    endpoint({
      path: '/posts/:id/article',
      group: 'Posts',
      summary: 'El artículo que publica un post: título, portada y texto por bloques',
      params: { id: postId('2133665154470683001', 'ID del post del artículo') },
      load: fetchArticle,
      map: mapArticle,
      notFound: 'This post has no article',
    }),

    // ---------------------------------------------------------------- communities
    endpoint({
      path: '/communities/:id',
      group: 'Comunidades',
      summary: 'Comunidad: descripción, tema, miembros, creador y reglas',
      params: { id: communityId },
      load: fetchCommunity,
      map: mapCommunity,
      notFound: 'Community not found',
    }),
    endpoint({
      path: '/communities/:id/posts',
      group: 'Comunidades',
      summary: 'Los 20 posts destacados (más gustados) de la comunidad',
      params: { id: communityId },
      load: ({ id }) => ifCommunity(id, () => fetchCommunityPosts({ id })),
      map: (data, { id }) => mapCommunityPosts({ id, data }),
      notFound: 'Community not found',
      store: (page, { id }) => ({ posts: page.posts.map(xPost), source: { kind: 'community', key: id } }),
    }),
    endpoint({
      path: '/communities/:id/media',
      group: 'Comunidades',
      summary: 'Los últimos posts con fotos o vídeos de la comunidad (hasta 30; sin sesión X no da más)',
      params: { id: communityId },
      load: ({ id }) => ifCommunity(id, () => fetchCommunityMedia({ id })),
      map: (data, { id }) => mapCommunityMedia({ id, data }),
      notFound: 'Community not found',
      store: (page, { id }) => ({ posts: page.posts.map(xPost), source: { kind: 'community', key: id } }),
    }),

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

    // ---------------------------------------------------------------- lives and Spaces
    endpoint({
      path: '/broadcasts/:id',
      group: 'Directos y Spaces',
      summary: 'Un directo de vídeo (en emisión o grabado): título, estado, espectadores y enlace HLS para verlo',
      params: { id: param.path('ID de /i/broadcasts/<id>', '1jMJgkXmPojJL', { pattern: BROADCAST_ID_PATTERN }) },
      load: fetchBroadcast,
      map: mapBroadcast,
      notFound: 'Broadcast not found',
    }),
    endpoint({
      path: '/spaces/:id',
      group: 'Directos y Spaces',
      summary: 'Un Space (audio en directo): título, estado, anfitrión, fotos de ponentes y oyentes (sin el audio)',
      params: { id: param.path('ID de /i/spaces/<id>', '1MnxnMDeQLeJO', { pattern: BROADCAST_ID_PATTERN }) },
      load: fetchSpace,
      map: mapSpace,
      notFound: 'Space not found',
    }),

    // ---------------------------------------------------------------- sports
    endpoint({
      path: '/sports/nba/games',
      group: 'Deportes',
      summary: 'Partidos de la NBA de ayer a dentro de 3 días, con marcador',
      load: fetchNbaGames,
      map: mapNbaGames,
      notFound: 'No games',
    }),
    endpoint({
      path: '/sports/nfl/games',
      group: 'Deportes',
      summary: 'Partidos de la NFL de los últimos 4 días a los próximos 7, con marcador',
      load: fetchNflGames,
      map: mapNflGames,
      notFound: 'No games',
    }),
    endpoint({
      path: '/sports/nfl/standings',
      group: 'Deportes',
      summary: 'Clasificación de la NFL por división',
      load: fetchNflStandings,
      map: mapNflStandings,
      notFound: 'No standings',
    }),
  ],
})
