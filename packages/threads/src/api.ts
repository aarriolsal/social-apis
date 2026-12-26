// Threads' endpoints (mounted under /api/threads): each one with its parameters, how it
// loads Threads' data and how it maps it. Also the catalog of GET /api/threads.

import { defineApi, endpoint, param } from '@social-apis/core/server'
import {
  fetchPost,
  fetchPostParents,
  fetchPostRelated,
  fetchPostReplies,
  fetchSearchPosts,
  fetchSearchProfiles,
  fetchSearchTags,
  fetchTag,
  fetchTagProfiles,
  fetchUser,
  fetchUserInterests,
  fetchUserLinks,
  fetchUserMedia,
  fetchUserReplies,
  fetchUserReposts,
  fetchUserThreads,
  toPostId,
} from './fetch'
import {
  mapPostParents,
  mapPostRelated,
  mapPostReplies,
  mapPostResponse,
  mapSearchPosts,
  mapSearchProfiles,
  mapSearchTags,
  mapTag,
  mapTagProfiles,
  mapUserInterests,
  mapUserLinks,
  mapUserMedia,
  mapUserProfile,
  mapUserReplies,
  mapUserReposts,
  mapUserThreads,
} from './map'
import { SEARCH_SORTS, type SearchResponses } from './search'
import { threadsPost, threadsProfile, threadsProfileSummary } from './store'

const username = param.path('Nombre de usuario, sin @', 'zuck', { pattern: /^[\w.]{1,30}$/ })
const code = param.path('Código de la URL (/@usuario/post/<código>) o ID numérico', 'DhJACmWiP3Y', { pattern: /^(\d{1,25}|[\w-]{1,20})$/ })
const sort = param.oneOf(SEARCH_SORTS, 'all', 'all (Destacados + Recientes, sin duplicados), top o recent')
const tag = param.path('Nombre del tag, sin #', 'otan', { max: 100 })

// Raw output of a merged search: the single Threads answer, or one per tab.
const rawSearch = (responses: SearchResponses) => {
  const values = Object.values(responses)
  return values.length === 1 ? values[0] : responses
}

// The post's data, by URL code or id.
const byCode =
  <T>(load: (input: { postId: string }) => Promise<T | null>) =>
  ({ code }: { code: string }) => {
    const postId = toPostId(code)
    return postId ? load({ postId }) : Promise.resolve(null)
  }

// The same, along with the post id its mapping needs.
const withPostId =
  <T>(load: (input: { postId: string }) => Promise<T | null>) =>
  async ({ code }: { code: string }) => {
    const postId = toPostId(code)
    const response = postId ? await load({ postId }) : null
    return postId && response ? { postId, response } : null
  }

export const threadsApi = defineApi({
  id: 'threads',
  port: 3101,
  mediaHosts: ['cdninstagram.com', 'fbcdn.net'],
  // What the background jobs ask to keep a followed profile or tag up to date.
  refresh: {
    profile: (key) => [`/users/${encodeURIComponent(key)}`, `/users/${encodeURIComponent(key)}/threads`],
    tag: (key) => [`/tags/${encodeURIComponent(key)}`],
  }, // A search on a schedule.
  // Read by its code, which is in its link.
  postPath: ({ url }) => {
    const code = url?.match(/\/post\/([\w-]+)/)?.[1]
    return code ? `/posts/${encodeURIComponent(code)}` : null
  },
  collect: {
    search: {
      group: 'search',
      label: 'Búsqueda',
      params: [{ name: 'q', label: 'Buscar', placeholder: 'Palabras o #tag' }],
      paths: ({ q }) => [`/search?q=${encodeURIComponent(q)}`],
      title: ({ q }) => q,
    },
  },

  endpoints: [
    // ---------------------------------------------------------------- profiles
    endpoint({
      path: '/users/:username',
      group: 'Perfiles',
      summary: 'Perfil: bio, enlaces, seguidores, verificación',
      params: { username },
      load: fetchUser,
      map: mapUserProfile,
      notFound: 'User not found',
      store: (profile) => ({ profiles: [threadsProfile(profile)] }),
    }),
    endpoint({
      path: '/users/:username/threads',
      group: 'Perfiles',
      summary: 'Pestaña «Hilos»',
      params: { username },
      load: fetchUserThreads,
      map: (response, { username }) => mapUserThreads({ username, response }),
      notFound: 'User not found',
      store: (page) => ({ posts: page.threads.map(threadsPost) }),
    }),
    endpoint({
      path: '/users/:username/replies',
      group: 'Perfiles',
      summary: 'Pestaña «Respuestas»: cada respuesta con los posts a los que contesta',
      params: { username },
      load: fetchUserReplies,
      map: (response, { username }) => mapUserReplies({ username, response }),
      notFound: 'User not found',
      store: (page) => ({ posts: page.replies.map(threadsPost) }),
    }),
    endpoint({
      path: '/users/:username/media',
      group: 'Perfiles',
      summary: 'Pestaña «Multimedia»: hilos con fotos o vídeos',
      params: { username },
      load: fetchUserMedia,
      map: (response, { username }) => mapUserMedia({ username, response }),
      notFound: 'User not found',
      store: (page) => ({ posts: page.threads.map(threadsPost) }),
    }),
    endpoint({
      path: '/users/:username/reposts',
      group: 'Perfiles',
      summary: 'Pestaña «Reposts»',
      params: { username },
      load: fetchUserReposts,
      map: (response, { username }) => mapUserReposts({ username, response }),
      notFound: 'User not found',
      store: (page) => ({ posts: page.reposts.map((repost) => threadsPost(repost.post)) }),
    }),
    endpoint({
      path: '/users/:username/interests',
      group: 'Perfiles',
      summary: 'Intereses que el perfil enseña',
      params: { username },
      load: fetchUserInterests,
      map: mapUserInterests,
      notFound: 'User not found',
    }),
    endpoint({
      path: '/users/:username/links',
      group: 'Perfiles',
      summary: 'Enlaces de la bio',
      params: { username },
      load: fetchUserLinks,
      map: mapUserLinks,
      notFound: 'User not found',
    }),

    // ---------------------------------------------------------------- posts
    endpoint({
      path: '/posts/:code',
      group: 'Posts',
      summary: 'Un post',
      params: { code },
      load: byCode(fetchPost),
      map: mapPostResponse,
      notFound: 'Post not found',
      store: (post) => ({ posts: [threadsPost(post)] }),
    }),
    endpoint({
      path: '/posts/:code/replies',
      group: 'Posts',
      summary: 'Respuestas a un post',
      params: { code },
      load: withPostId(fetchPostReplies),
      map: mapPostReplies,
      notFound: 'Post not found',
      store: (page) => ({ posts: page.replies.map(threadsPost) }),
    }),
    endpoint({
      path: '/posts/:code/parents',
      group: 'Posts',
      summary: 'Posts por encima de una respuesta, del primero a su padre',
      params: { code },
      load: withPostId(fetchPostParents),
      map: mapPostParents,
      notFound: 'Post not found',
      store: (page) => ({ posts: page.parents.map(threadsPost) }),
    }),
    endpoint({
      path: '/posts/:code/related',
      group: 'Posts',
      summary: 'Hilos relacionados (los que ve un visitante debajo del post)',
      params: { code },
      load: withPostId(fetchPostRelated),
      map: mapPostRelated,
      notFound: 'Post not found',
      store: (page) => ({ posts: page.related.map(threadsPost) }),
    }),

    // ---------------------------------------------------------------- search
    endpoint({
      path: '/search',
      group: 'Búsqueda',
      summary: 'Hilos por palabra clave (unos 45 juntando Destacados, Recientes y el tag)',
      params: { q: param.query('Texto a buscar', 'inteligencia artificial'), sort },
      load: ({ q, sort }) => fetchSearchPosts({ query: q, sort }),
      map: (responses, { q }) => mapSearchPosts({ query: q, responses }),
      raw: rawSearch,
      store: (found, { q }) => ({ posts: found.threads.map(threadsPost), source: { kind: 'search', key: q } }),
    }),
    endpoint({
      path: '/search/users',
      group: 'Búsqueda',
      summary: 'Perfiles por palabra clave',
      params: { q: param.query('Texto a buscar', 'mosseri') },
      load: ({ q }) => fetchSearchProfiles({ query: q }),
      map: (response, { q }) => mapSearchProfiles({ query: q, response }),
      store: (found) => ({ profiles: found.profiles.map(threadsProfileSummary) }),
    }),
    endpoint({
      path: '/search/tags',
      group: 'Búsqueda',
      summary: 'Sugerencias de tags para un nombre a medias',
      params: { q: param.query('Texto a buscar', 'españa') },
      load: ({ q }) => fetchSearchTags({ query: q }),
      map: (response, { q }) => mapSearchTags({ query: q, response }),
    }),

    // ---------------------------------------------------------------- tags
    endpoint({
      path: '/tags/:tag',
      group: 'Tags',
      summary: 'Contadores e hilos de un tag',
      params: { tag, sort },
      load: fetchTag,
      map: mapTag,
      raw: (data) => rawSearch(data.threads),
      store: (tag) => ({
        posts: tag.threads.map((post) => ({ ...threadsPost(post), hashtags: [tag.tag] })),
        source: { kind: 'tag', key: tag.tag },
      }),
    }),
    endpoint({
      path: '/tags/:tag/profiles',
      group: 'Tags',
      summary: 'Perfiles relacionados con un tag',
      params: { tag },
      load: fetchTagProfiles,
      map: (response, { tag }) => mapTagProfiles({ tag, response }),
      store: (found) => ({ profiles: found.profiles.map(threadsProfileSummary) }),
    }),
  ],
})
