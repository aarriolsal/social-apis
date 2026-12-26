// Telegram's endpoints (mounted under /api/telegram): what anyone can see without an
// account, from t.me's public pages. Also the catalog of GET /api/telegram.

import { defineApi, endpoint, param, rawData } from '@social-apis/core/server'
import { POST_ID_PATTERN, USERNAME_PATTERN } from './consts'
import { fetchChannelPosts, fetchChannelSearch, fetchComments, fetchPost, fetchProfile, fetchUser } from './fetch'
import { mapCard, mapChannelInfo, mapChannelPosts, mapChannelSearch, mapComments, mapPostPage, mapProfile } from './map'
import { telegramPost, telegramProfile } from './store'

const username = param.path('Nombre público, sin @', 'durov', { pattern: USERNAME_PATTERN })
const postId = param.path('Número del mensaje (t.me/<canal>/<número>)', '400', { pattern: POST_ID_PATTERN })
const cursor = (description: string) => param.optional(description, '', { pattern: POST_ID_PATTERN })
const toNumber = (value: string | null) => (value ? Number(value) : null)

// What was typed as a @name: «@durov», «durov» or a t.me link.
const usernameOf = (query: string) => {
  const name = query
    .trim()
    .replace(/^@/, '')
    .replace(/^(?:https?:\/\/)?(?:t|telegram)\.me\/(?:s\/)?/i, '')
    .split(/[/?#]/)[0]
  return USERNAME_PATTERN.test(name) ? name : null
}

export const telegramApi = defineApi({
  id: 'telegram',
  port: 3105,
  mediaHosts: ['telesco.pe'],
  // What the background jobs ask to keep a channel up to date, and how they read its older
  // posts when it's in the index (10 pages, about 200 posts).
  refresh: {
    profile: (key) => [`/users/${encodeURIComponent(key)}`, `/channels/${encodeURIComponent(key)}/posts`],
  },
  // Public channels the app reads on its own («Índice de Telegram» in Recolección), so the
  // Archive can search them: added by hand or found in the posts of those already in it.
  index: {
    kind: 'profile',
    title: 'Índice de Telegram',
    item: ['canal', 'canales'],
    placeholder: '@canal o enlace t.me',
    sizeLabel: 'Suscriptores',
    key: USERNAME_PATTERN.source,
    parse: usernameOf,
    // Only public channels with a web preview and enough subscribers.
    accept: (card, minSize) => {
      const data = rawData<{ type?: string; has_preview?: boolean; subscribers?: number | null }>(card)
      const size = data.subscribers ?? null
      const reason =
        data.type !== 'channel'
          ? `Es ${data.type === 'group' ? 'un grupo' : data.type === 'bot' ? 'un bot' : 'una persona'}`
          : !data.has_preview
            ? 'Sin vista pública'
            : (size ?? 0) < minSize
              ? `Menos de ${minSize} suscriptores`
              : null
      return { size, reason }
    },
    links: {
      domains: ['t.me', 'telegram.me'],
      pattern: '^https?://(?:t|telegram)\\.me/(?:s/)?([A-Za-z][A-Za-z0-9_]{3,31})(?:[/?#]|$)',
    },
  },
  // Kept as «channel/number».
  postPath: ({ id }) => {
    const [channel, number] = id.split('/')
    return channel && number ? `/channels/${encodeURIComponent(channel)}/posts/${encodeURIComponent(number)}` : null
  },
  backfill: {
    profile: {
      path: (key, before) => `/channels/${encodeURIComponent(key)}/posts${before ? `?before=${before}` : ''}`,
      next: (answer) => rawData<{ next_before?: number | null }>(answer).next_before ?? null,
      pages: 10,
    },
  },
  endpoints: [
    // ---------------------------------------------------------------- profiles
    endpoint({
      path: '/users/:username',
      group: 'Perfiles',
      summary:
        'Ficha de cualquier @nombre público: canal, grupo, persona o bot (título, descripción, foto, suscriptores o miembros y en línea, usuarios de un bot; contadores de fotos, vídeos y enlaces de los canales)',
      params: { username },
      load: fetchProfile,
      map: (data, { username }) => mapProfile(data, username),
      raw: (data) => data.card,
      notFound: 'User not found',
      store: (card) => ({ profiles: [telegramProfile(card)] }),
    }),
    endpoint({
      path: '/search/users',
      group: 'Perfiles',
      summary: 'El @nombre que se escribe, si existe (sin cuenta Telegram no tiene buscador de canales)',
      params: { q: param.query('@nombre, nombre o enlace t.me', 'telegram') },
      load: async ({ q }) => {
        const name = usernameOf(q)
        const card = name ? await fetchUser({ username: name }) : null
        return { name, card }
      },
      map: ({ name, card }, { q }) => ({ query: q, profiles: name && card ? [mapCard(card, name)] : [] }),
      store: (found) => ({ profiles: found.profiles.map(telegramProfile) }),
    }),

    // ---------------------------------------------------------------- channels
    endpoint({
      path: '/channels/:username',
      group: 'Canales',
      summary: 'Cabecera de la vista pública de un canal: título, foto, descripción y contadores',
      params: { username },
      load: fetchChannelPosts,
      map: mapChannelInfo,
      notFound: 'No public channel with that name',
    }),
    endpoint({
      path: '/channels/:username/posts',
      group: 'Canales',
      summary:
        'Unos 20 mensajes del canal, del más antiguo al más reciente: texto, fotos, vídeos, documentos, encuestas, vista previa de enlaces, respuestas, reenvíos, reacciones y visualizaciones',
      params: {
        username,
        before: cursor('Mensajes anteriores a este número (next_before de la página anterior)'),
        after: cursor('Mensajes posteriores a este número (next_after)'),
        around: cursor('Mensajes alrededor de este número'),
      },
      check: ({ before, after, around }) =>
        [before, after, around].filter(Boolean).length > 1 ? 'Use only one of before, after and around' : null,
      load: ({ username, before, after, around }) =>
        fetchChannelPosts({ username, before: toNumber(before), after: toNumber(after), around: toNumber(around) }),
      map: (data, { username }) => mapChannelPosts(data, username),
      notFound: 'No public channel with that name',
      store: (page) => ({ posts: page.posts.filter((post) => !post.is_service).map(telegramPost) }),
    }),
    endpoint({
      path: '/channels/:username/search',
      group: 'Canales',
      summary: 'Mensajes del canal que contienen un texto (el buscador de su vista pública)',
      params: {
        username,
        q: param.query('Texto o #etiqueta', 'update', { max: 100 }),
        before: cursor('Resultados anteriores a este número (next_before)'),
      },
      load: ({ username, q, before }) => fetchChannelSearch({ username, query: q, before: toNumber(before) }),
      map: (data, { username, q }) => mapChannelSearch(data, username, q),
      notFound: 'No public channel with that name',
      store: (found) => ({ posts: found.posts.filter((post) => !post.is_service).map(telegramPost) }),
    }),

    // ---------------------------------------------------------------- posts
    endpoint({
      path: '/channels/:username/posts/:id',
      group: 'Mensajes',
      summary: 'Un mensaje de un canal (t.me/<canal>/<número>)',
      params: { username, id: postId },
      load: ({ username, id }) => fetchPost({ username, id: Number(id) }),
      map: mapPostPage,
      notFound: 'Post not found',
      store: (post) => ({ posts: post.is_service ? [] : [telegramPost(post)] }),
    }),
    endpoint({
      path: '/channels/:username/posts/:id/comments',
      group: 'Mensajes',
      summary: 'Comentarios de un mensaje (solo canales con grupo de discusión), los últimos primero hasta `limit`',
      params: { username, id: postId, limit: param.int(1, 100, 50, 'Cuántos comentarios') },
      load: ({ username, id, limit }) => fetchComments({ username, id: Number(id), limit }),
      map: (data, { username, id }) => mapComments(data, username, Number(id)),
      notFound: 'Post not found',
    }),
  ],
})
