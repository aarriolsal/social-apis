// Instagram's endpoints (mounted under /api/instagram): each one with its parameters, how
// it loads Instagram's data and how it maps it. Also the catalog of GET /api/instagram.

import { defineApi, endpoint, param } from '@social-apis/core/server'
import {
  CODE_PATTERN,
  fetchLocation,
  fetchPopular,
  fetchPost,
  fetchPostComments,
  fetchProfile,
  fetchProfilePosts,
  fetchProfileReels,
  fetchRelatedReels,
  fetchSimilarAccounts,
  LOCATION_ID_PATTERN,
  popularSlug,
  USERNAME_PATTERN,
} from './fetch'
import {
  mapLocation,
  mapPopular,
  mapPost,
  mapPostComments,
  mapProfile,
  mapProfilePosts,
  mapProfileReels,
  mapRelatedReels,
  mapSearchUsers,
  mapSimilarAccounts,
} from './map'
import { searchUserProfiles, searchUsers } from './search'
import { instagramPost, instagramProfile, instagramProfileSummary } from './store'

const username = param.path('Nombre de usuario, sin @', 'midu.dev', { pattern: USERNAME_PATTERN })
const postCode = param.path('Código de la URL (/p/<código>/ o /reel/<código>/) o ID numérico', 'DhGSoV5DadM', { pattern: CODE_PATTERN })

// The profile's first batch of posts comes with the profile itself.
const firstPosts = async (username: string) => {
  const data = await fetchProfile({ username })
  return (
    data?.posts?.xig_user_by_username?.polaris_ordered_timeline_connection ??
    data?.profile.xig_user_by_username?.polaris_ordered_timeline_connection ??
    null
  )
}

export const instagramApi = defineApi({
  id: 'instagram',
  port: 3102,
  mediaHosts: ['cdninstagram.com', 'fbcdn.net'],
  // What the background jobs ask to keep a followed profile, topic or place up to date.
  refresh: {
    profile: (key) => [`/users/${encodeURIComponent(key)}`],
    tag: (key) => [`/popular/${encodeURIComponent(key)}`],
    place: (key) => [`/locations/${encodeURIComponent(key)}`],
  },
  // Read by its code, which is in its link.
  postPath: ({ url }) => {
    const code = url?.match(/\/(?:p|reel|tv)\/([\w-]+)/)?.[1]
    return code ? `/posts/${encodeURIComponent(code)}` : null
  },
  collect: {
    search: {
      group: 'search',
      label: 'Búsqueda',
      params: [{ name: 'q', label: 'Buscar', placeholder: 'Palabras o #tag' }],
      // Instagram has no search logged out: the popular reels of the topic.
      paths: ({ q }) => [`/popular/${encodeURIComponent(q.replace(/^#/, '').trim())}`],
      title: ({ q }) => q,
    },
  },
  endpoints: [
    // ---------------------------------------------------------------- profiles
    endpoint({
      path: '/users/:username',
      group: 'Perfiles',
      summary: 'Perfil, destacadas y últimos 12 posts',
      params: { username },
      load: fetchProfile,
      map: mapProfile,
      notFound: 'User not found',
      store: (profile) => ({ profiles: [instagramProfile(profile)], posts: profile.posts.map((post) => instagramPost(post, profile)) }),
    }),
    endpoint({
      path: '/users/:username/posts',
      group: 'Perfiles',
      summary: 'Posts del perfil de 12 en 12 (con el cursor de la tanda anterior)',
      params: {
        username,
        after: param.optional('Cursor: posts_cursor del perfil o next_cursor de la tanda anterior (vacío: la primera)', '', { max: 500 }),
      },
      load: ({ username, after }) => (after ? fetchProfilePosts({ username, after }) : firstPosts(username)),
      map: (connection, { username }) => mapProfilePosts({ username, connection }),
      notFound: 'User not found or invalid cursor',
      store: (page) => ({ posts: page.posts.map((post) => instagramPost(post)) }),
    }),
    endpoint({
      path: '/users/:username/reels',
      group: 'Perfiles',
      summary: 'Reels del perfil (su pestaña «Reels»), de 12 en 12, con reproducciones',
      params: {
        username,
        after: param.optional('Cursor: next_cursor de la tanda anterior (vacío: la primera)', '', { max: 500 }),
      },
      load: fetchProfileReels,
      map: (connection, { username }) => mapProfileReels({ username, connection }),
      notFound: 'User not found or invalid cursor',
      store: (page) => ({ posts: page.reels.map((post) => instagramPost(post)) }),
    }),
    endpoint({
      path: '/users/:username/similar',
      group: 'Perfiles',
      summary: 'Cuentas similares («Sugerencias para ti»)',
      params: { username },
      load: fetchSimilarAccounts,
      map: mapSimilarAccounts,
      notFound: 'User not found',
      store: (found) => ({ profiles: found.accounts.map(instagramProfileSummary) }),
    }),
    endpoint({
      path: '/search/users',
      group: 'Perfiles',
      summary: 'Buscar perfiles (vía Threads: solo cuentas con perfil en Threads)',
      params: { q: param.query('Nombre o palabra clave', 'midu') },
      load: ({ q }) => searchUsers({ query: q }),
      map: (response, { q }) => mapSearchUsers({ query: q, profiles: searchUserProfiles(q, response) }),
      store: (found) => ({ profiles: found.profiles.map(instagramProfileSummary) }),
    }),

    // ---------------------------------------------------------------- posts
    endpoint({
      path: '/posts/:code',
      group: 'Posts',
      summary: 'Un post o reel, con comentarios y más posts del autor',
      params: { code: postCode },
      load: fetchPost,
      map: mapPost,
      notFound: 'Post not found',
      store: (post) => ({ posts: [instagramPost(post), ...post.author_posts.map((other) => instagramPost(other, post.author))] }),
    }),
    endpoint({
      path: '/posts/:code/comments',
      group: 'Posts',
      summary: 'Más comentarios de un post, de 10 en 10, tras los que trae /posts/:code',
      params: {
        code: postCode,
        after: param.query('Cursor: comments_cursor del post o next_cursor de la página anterior', '', { max: 500 }),
      },
      load: fetchPostComments,
      map: mapPostComments,
      notFound: 'Post not found or invalid cursor',
    }),
    endpoint({
      path: '/posts/:code/related',
      group: 'Posts',
      summary: 'Reels que siguen a uno (primero del mismo autor), de 8 en 8',
      params: { code: postCode, after: param.optional('Cursor: next_cursor de la tanda anterior (vacío: la primera)', '', { max: 500 }) },
      load: fetchRelatedReels,
      map: mapRelatedReels,
      notFound: 'Post not found or invalid cursor',
      store: (page) => ({ posts: page.reels.map((post) => instagramPost(post)) }),
    }),

    // ---------------------------------------------------------------- places and topics
    endpoint({
      path: '/locations/:id',
      group: 'Ubicaciones',
      summary: 'Un lugar (categoría, coordenadas, dirección) y sus ~15 posts destacados',
      params: { id: param.path('ID de /explore/locations/<id>/', '212988663', { pattern: LOCATION_ID_PATTERN }) },
      load: fetchLocation,
      map: mapLocation,
      notFound: 'Location not found',
      store: (place, { id }) => ({ posts: place.posts.map((post) => instagramPost(post)), source: { kind: 'place', key: id } }),
    }),
    endpoint({
      path: '/popular/:keyword',
      group: 'Populares',
      summary: 'Reels populares de un tema (unos 25, con likes y fechas) y búsquedas relacionadas',
      params: { keyword: param.path('Tema, como en /popular/<tema>/', 'otan', { max: 100 }) },
      load: ({ keyword }) => fetchPopular({ keyword: popularSlug(keyword) }),
      map: (data, { keyword }) => mapPopular({ keyword: popularSlug(keyword), data }),
      notFound: 'Keyword not found',
      store: (topic) => ({ posts: topic.reels.map((post) => instagramPost(post)), source: { kind: 'tag', key: topic.keyword } }),
    }),
  ],
})
