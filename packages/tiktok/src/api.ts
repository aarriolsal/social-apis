// TikTok's endpoints (mounted under /api/tiktok): each one with its parameters, how it
// loads TikTok's data and how it maps it. Also the catalog of GET /api/tiktok.

import { defineApi, endpoint, param } from '@social-apis/core/server'
import {
  fetchCategories,
  fetchCommentReplies,
  fetchComments,
  fetchSubtitles,
  fetchExplore,
  fetchLive,
  fetchUser,
  fetchVideo,
  fetchVideoMedia,
  fetchUserVideos,
  fetchUserReposts,
  fetchUserPlaylists,
  fetchUserStories,
  fetchPlaylist,
  PLAYLIST_ID_PATTERN,
  searchWithAccount,
  SEARCH_TYPES,
  USERNAME_PATTERN,
  VIDEO_ID_PATTERN,
} from './fetch'
import {
  mapCategories,
  mapCommentReplies,
  mapComments,
  mapExplore,
  mapLive,
  mapPlaylistPage,
  mapSearch,
  mapUser,
  mapUserPlaylists,
  mapUserReposts,
  mapUserStories,
  mapUserVideos,
  mapVideoPage,
} from './map'
import { tiktokProfile, tiktokVideo } from './store'

const username = param.path('Nombre de usuario, sin @', 'nasa', { pattern: USERNAME_PATTERN })
const videoId = param.path('ID de /video/<id>', '7716174815970856210', { pattern: VIDEO_ID_PATTERN })
const playlistId = param.path('ID de una lista de reproducción (de /users/:username/playlists)', '7665503877638966030', {
  pattern: PLAYLIST_ID_PATTERN,
})
const commentId = param.path('ID del comentario (su id en /videos/<id>/comments)', '7722610857909486358', { pattern: /^\d{8,25}$/ })
const subtitleLanguage = param.path('Idioma de los subtítulos, como viene en «subtitles» (p. ej. spa-ES)', 'eng-US', {
  pattern: /^[a-zA-Z]{2,4}(?:-[a-zA-Z0-9]{2,8})*$/,
  max: 24,
})
const cursor = param.optional('next_cursor de la página anterior', '', { pattern: /^\d{1,20}$/, max: 20 })

// Checked first, so an unknown user or video does not start a Chrome.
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
  port: 3104,
  mediaHosts: ['tiktokcdn.com', 'tiktokcdn-eu.com', 'tiktokcdn-us.com', 'ibyteimg.com', 'byteimg.com'],
  // What the background jobs ask to keep a followed profile up to date: only its card and
  // figures (its videos are read with Chrome: asking for them unattended brings captchas).
  refresh: {
    // Its stories too: they last a day, so this is the only way to keep them.
    profile: (key) => [`/users/${encodeURIComponent(key)}`, `/users/${encodeURIComponent(key)}/stories`],
  },
  // What's popular, by category, on a schedule (read without the browser).
  postPath: ({ id }) => `/videos/${encodeURIComponent(id)}`,
  collect: {
    search: {
      group: 'search',
      label: 'Búsqueda',
      account: true,
      params: [{ name: 'q', label: 'Buscar', placeholder: 'Palabras o #tag' }],
      paths: ({ q }) => [`/search?q=${encodeURIComponent(q)}&type=videos`],
      title: ({ q }) => q,
    },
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
      summary: 'Vídeos del perfil, 15 por página, de los más nuevos a los más antiguos',
      params: { username, cursor },
      load: ({ username, cursor }) => fetchUserVideos({ username, cursor: cursor || undefined }),
      map: (data, { username }) => mapUserVideos({ username, data }),
      notFound: 'User not found',
      store: (page) => ({ posts: page.videos.map(tiktokVideo) }),
    }),
    endpoint({
      path: '/users/:username/reposts',
      group: 'Perfiles',
      summary: 'Vídeos que ha reposteado el perfil, 30 por página',
      params: { username, cursor },
      load: ({ username, cursor }) => fetchUserReposts({ username, cursor: cursor || undefined }),
      map: (data, { username }) => mapUserReposts({ username, data }),
      notFound: 'User not found',
      store: (page) => ({ posts: page.videos.map(tiktokVideo) }),
    }),
    endpoint({
      path: '/users/:username/stories',
      group: 'Perfiles',
      summary: 'Historias del perfil (las de las últimas 24 horas), de la más antigua a la más nueva',
      params: { username, cursor },
      load: ({ username, cursor }) => fetchUserStories({ username, cursor: cursor || undefined }),
      map: (data, { username }) => mapUserStories({ username, data }),
      notFound: 'User not found',
      // Kept as the profile's stories (origin «story» in the archive), as they go after a day.
      store: (page) => ({ posts: page.stories.map(tiktokVideo), source: { kind: 'story', key: page.username.toLowerCase() } }),
    }),
    endpoint({
      path: '/users/:username/playlists',
      group: 'Perfiles',
      summary: 'Listas de reproducción del perfil: nombre, portada y nº de vídeos',
      params: { username, cursor },
      load: ({ username, cursor }) => fetchUserPlaylists({ username, cursor: cursor || undefined }),
      map: (data, { username }) => mapUserPlaylists({ username, data }),
      notFound: 'User not found',
    }),
    endpoint({
      path: '/playlists/:id',
      group: 'Vídeos',
      summary: 'Una lista de reproducción y sus vídeos, 30 por página',
      params: { id: playlistId, cursor },
      load: ({ id, cursor }) => fetchPlaylist({ id, cursor: cursor || undefined }),
      map: (data, { id }) => mapPlaylistPage({ id, data }),
      notFound: 'Playlist not found',
      store: (page) => ({ posts: page.videos.map(tiktokVideo) }),
    }),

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
      path: '/videos/:id/subtitles/:language',
      group: 'Vídeos',
      summary: 'Los subtítulos del vídeo en un idioma (WebVTT, para un <track>): sus idiomas, en «subtitles» de /videos/:id',
      params: { id: videoId, language: subtitleLanguage },
      handle: async ({ id, language }, context) => {
        const text = await fetchSubtitles({ id, language })
        if (text === null) return context.json({ error: 'Subtitles not found' }, 404)
        return new Response(text, { headers: { 'content-type': 'text/vtt; charset=utf-8', 'cache-control': 'private, max-age=3600' } })
      },
    }),
    endpoint({
      path: '/videos/:id/comments',
      group: 'Vídeos',
      summary: 'Comentarios del vídeo, 20 por página, y el total',
      params: { id: videoId, cursor },
      load: ({ id, cursor }) => ifVideo(id, () => fetchComments({ id, cursor: cursor || undefined })),
      map: (data, { id }) => mapComments({ id, data }),
      notFound: 'Video not found',
    }),
    endpoint({
      path: '/videos/:id/comments/:comment/replies',
      group: 'Vídeos',
      summary: 'Respuestas a un comentario, 20 por página, y a qué respuesta contesta cada una',
      params: { id: videoId, comment: commentId, cursor },
      load: ({ id, comment, cursor }) => fetchCommentReplies({ id, comment, cursor: cursor || undefined }),
      map: (data, { id, comment }) => mapCommentReplies({ id, comment, data }),
      notFound: 'Comment not found',
    }),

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
        cursor,
      },
      load: ({ q, type, cursor }) => searchWithAccount({ query: q, type, cursor: cursor || undefined }),
      map: (data, { q, type }) => mapSearch({ query: q, type, data }),
      notFound: 'No results',
      store: (found) => ({ posts: found.videos.map(tiktokVideo), profiles: found.users.map(tiktokProfile) }),
    }),
  ],
})
