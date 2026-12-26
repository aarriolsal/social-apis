// X's endpoints (mounted under /api/x): each one with its parameters, how it loads X's
// data and how it maps it. Also the catalog of GET /api/x.

import { defineApi, endpoint, param } from '@social-apis/core/server'
import {
  BROADCAST_ID_PATTERN,
  fetchBroadcast,
  fetchNbaGames,
  fetchNflGames,
  fetchNflStandings,
  fetchSpace,
  TRENDING_LANGUAGES,
} from './fetch'
import { mapBroadcast, mapSpace } from './mapLive'
import { mapNbaGames, mapNflGames, mapNflStandings } from './mapSports'
import { TRENDING_PLACES } from './places'
import { placeName, languageName, PERIOD_OPTIONS } from './apiParams'
import { POST_ENDPOINTS } from './apiPosts'
import { PROFILE_ENDPOINTS } from './apiProfiles'
import { TREND_ENDPOINTS } from './apiTrends'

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
    ...PROFILE_ENDPOINTS,
    ...POST_ENDPOINTS,
    ...TREND_ENDPOINTS,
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
