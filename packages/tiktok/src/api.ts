// TikTok's endpoints (mounted under /api/tiktok): each one with its parameters, how it
// loads TikTok's data and how it maps it. Also the catalog of GET /api/tiktok.

import { defineApi, endpoint, param } from '@social-apis/core/server'
import { fetchUserVideos, fetchVideoExtras, MAX_VIDEO_PAGE, searchWithAccount, SEARCH_TYPES } from './account'
import {
  fetchCategories,
  fetchExplore,
  fetchLive,
  fetchUser,
  fetchVideo,
  fetchVideoMedia,
  USERNAME_PATTERN,
  VIDEO_ID_PATTERN,
} from './fetch'
import { mapCategories, mapComments, mapExplore, mapLive, mapRelated, mapSearch, mapUser, mapUserVideos, mapVideoPage } from './map'
import { tiktokProfile, tiktokVideo } from './store'

const username = param.path('Nombre de usuario, sin @', 'nasa', { pattern: USERNAME_PATTERN })
const videoId = param.path('ID de /video/<id>', '7716174815970856210', { pattern: VIDEO_ID_PATTERN })

// Checked first, so an unknown user or video does not start a Chrome.
const ifUser = async <T>(name: string, load: () => Promise<T>) => ((await fetchUser({ username: name })) ? load() : null)
const ifVideo = async <T>(id: string, load: () => Promise<T>) => ((await fetchVideo({ id })) ? load() : null)

// Headers of TikTok's video file passed on to the player.
const MEDIA_HEADERS = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'last-modified']

// «Explorar»'s categories (as /explore/categories gives them), for choosing one to collect.
const EXPLORE_CATEGORIES = (
  [
    [120, 'Todo'],
    [101, 'Programas'],
    [104, 'Humor'],
    [100, 'Anime y cómics'],
    [103, 'Videojuegos'],
    [105, 'Día a día'],
    [112, 'Deportes'],
    [116, 'Educación'],
    [111, 'Comida'],
    [114, 'Sociedad'],
    [107, 'Relaciones'],
    [102, 'Belleza'],
    [113, 'Animales'],
    [115, 'Coches'],
    [106, 'Familia'],
    [109, 'Moda'],
    [118, 'Tecnología'],
    [108, 'Drama'],
    [117, 'Fitness y salud'],
    [119, 'Canto y baile'],
    [110, 'Playback'],
  ] as const
).map(([value, label]) => ({ value: String(value), label }))

export const tiktokApi = defineApi({
  id: 'tiktok',
  // What the background jobs ask to keep a followed profile up to date: only its card and
  // figures (its videos are read with Chrome: asking for them unattended brings captchas).
  refresh: {
    profile: (key) => [`/users/${encodeURIComponent(key)}`],
  },
  // What's popular, by category, on a schedule (read without the browser).
  collect: {
    explore: {
      group: 'trend',
      label: 'Populares',
      params: [{ name: 'category', label: 'Categoría', options: EXPLORE_CATEGORIES, default: '120' }],
      paths: ({ category }) => [`/explore?category=${Number(category) || 120}`],
      title: ({ category }) => EXPLORE_CATEGORIES.find((item) => item.value === category)?.label ?? `Categoría ${category}`,
    },
  },
  endpoints: [
    // ---------------------------------------------------------------- profiles
    endpoint({
      path: '/users/:username',
      group: 'Perfiles',
      summary: 'Perfil: bio, enlace, seguidores, likes, nº de vídeos y si está en directo',
      params: { username },
      load: fetchUser,
      map: mapUser,
      notFound: 'User not found',
      store: (profile) => ({ profiles: [tiktokProfile(profile)] }),
    }),
    endpoint({
      path: '/users/:username/videos',
      group: 'Perfiles',
      summary:
        'Vídeos del perfil, unos 25 por página (la 1ª tarda unos segundos: se leen con un Chrome sin pantalla; las siguientes siguen bajando en la misma pestaña)',
      params: { username, page: param.int(1, MAX_VIDEO_PAGE, 1, 'Página') },
      load: ({ username, page }) => ifUser(username, () => fetchUserVideos({ username, page })),
      map: (data, { username, page }) => mapUserVideos({ username, page, data }),
      notFound: 'User not found',
      store: (page) => ({ posts: page.videos.map(tiktokVideo) }),
    }),

    // ---------------------------------------------------------------- videos
    endpoint({
      path: '/videos/:id',
      group: 'Vídeos',
      summary: 'Un vídeo: descripción, autor, estadísticas, música, hashtags y subtítulos',
      params: { id: videoId },
      load: fetchVideo,
      map: mapVideoPage,
      notFound: 'Video not found',
      store: (video) => ({ posts: [tiktokVideo(video)] }),
    }),
    endpoint({
      path: '/videos/:id/media',
      group: 'Vídeos',
      summary: 'El fichero MP4 del vídeo (admite Range). TikTok solo lo sirve con sus cookies: pasa por este servidor',
      params: { id: videoId },
      handle: async ({ id }, context) => {
        const response = await fetchVideoMedia({ id, range: context.req.header('range') ?? null })
        if (!response) return context.json({ error: 'Video not found' }, 404)
        if (!response.ok) {
          await response.body?.cancel()
          return context.json({ error: 'TikTok refused the video file', message: `HTTP ${response.status}` }, 502)
        }
        const headers = new Headers({ 'cache-control': 'private, max-age=600' })
        for (const name of MEDIA_HEADERS) {
          const value = response.headers.get(name)
          if (value) headers.set(name, value)
        }
        return new Response(response.body, { status: response.status, headers })
      },
    }),
    endpoint({
      path: '/videos/:id/comments',
      group: 'Vídeos',
      summary: 'Primeros comentarios del vídeo (Chrome sin pantalla)',
      params: { id: videoId },
      load: ({ id }) => ifVideo(id, async () => (await fetchVideoExtras({ id })).comments),
      map: (pages, { id }) => mapComments({ id, pages }),
      notFound: 'Video not found',
    }),
    endpoint({
      path: '/videos/:id/related',
      group: 'Vídeos',
      summary: 'Vídeos relacionados (Chrome sin pantalla)',
      params: { id: videoId },
      load: ({ id }) => ifVideo(id, async () => (await fetchVideoExtras({ id })).related),
      map: (pages, { id }) => mapRelated({ id, pages }),
      notFound: 'Video not found',
      store: (page) => ({ posts: page.videos.map(tiktokVideo) }),
    }),

    // ---------------------------------------------------------------- explore and lives
    endpoint({
      path: '/explore/categories',
      group: 'Explorar',
      summary: 'Categorías de «Explorar»',
      load: fetchCategories,
      map: mapCategories,
      notFound: 'No categories',
    }),
    endpoint({
      path: '/explore',
      group: 'Explorar',
      summary: 'Vídeos populares de una categoría (cada llamada trae otros)',
      params: { category: param.int(100, 999, 120, 'ID de la categoría (120 = todas)') },
      load: fetchExplore,
      map: (data, { category }) => mapExplore({ category, data }),
      notFound: 'Unknown category',
      store: (page, { category }) => ({ posts: page.videos.map(tiktokVideo), source: { kind: 'trend', key: `explore:${category}` } }),
    }),
    endpoint({
      path: '/live',
      group: 'Directos',
      summary: 'Directos en emisión ahora',
      load: fetchLive,
      map: mapLive,
      notFound: 'No lives',
    }),

    // ---------------------------------------------------------------- search
    endpoint({
      path: '/search',
      group: 'Búsqueda (con cuenta)',
      summary: 'Buscar vídeos o personas. Necesita una cuenta de TikTok conectada en «Cuentas»',
      params: {
        q: param.query('Texto o #hashtag', 'recetas', { max: 100 }),
        type: param.oneOf(SEARCH_TYPES, 'top', 'Qué buscar'),
        pages: param.int(1, 3, 1, 'Páginas a cargar'),
      },
      load: ({ q, type, pages }) => searchWithAccount({ query: q, type, pages }),
      map: (captured, { q, type }) => mapSearch({ query: q, type, pages: captured }),
      notFound: 'No results',
      store: (found) => ({ posts: found.videos.map(tiktokVideo), profiles: found.users.map(tiktokProfile) }),
    }),
  ],
})
