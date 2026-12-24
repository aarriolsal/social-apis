// __NAME__'s endpoints (mounted under /api/__ID__), and the catalog of GET /api/__ID__.
import { defineApi, endpoint, param } from '@social-apis/core/server'
import { USERNAME_PATTERN } from './consts'
import { fetchPost, fetchUser, fetchUserPosts, searchUsers } from './fetch'
import { mapPost, mapSearchUsers, mapUser, mapUserPosts } from './map'
import { __CAMEL__Post, __CAMEL__Profile } from './store'

const username = param.path('Nombre de usuario, sin @', '__EXAMPLE__', { pattern: USERNAME_PATTERN })
const postId = param.path('Id del post', '1', { pattern: /^[\w-]{1,64}$/ })

export const __CAMEL__Api = defineApi({
  id: '__ID__',
  // Its service's port on this computer (scripts/services.ts).
  port: __PORT__,
  // Where its photos and videos are: what «Descargar» may fetch.
  mediaHosts: ['__HOST__'],
  // What the background jobs ask to keep a followed profile up to date.
  refresh: {
    profile: (key) => [`/users/${encodeURIComponent(key)}`, `/users/${encodeURIComponent(key)}/posts`],
  },
  // A kept post on its own, to tell whether it was deleted.
  postPath: ({ id }) => `/posts/${encodeURIComponent(id)}`,
  endpoints: [
    endpoint({
      path: '/users/:username',
      group: 'Perfiles',
      summary: 'Perfil: nombre, bio y seguidores',
      params: { username },
      load: fetchUser,
      map: mapUser,
      notFound: 'User not found',
      store: (user) => ({ profiles: [__CAMEL__Profile(user)] }),
    }),
    endpoint({
      path: '/users/:username/posts',
      group: 'Perfiles',
      summary: 'Perfil y sus últimos posts',
      params: { username },
      load: fetchUserPosts,
      map: mapUserPosts,
      notFound: 'User not found',
      store: (answer) => ({ profiles: [__CAMEL__Profile(answer.user)], posts: answer.posts.map(__CAMEL__Post) }),
    }),
    endpoint({
      path: '/posts/:id',
      group: 'Posts',
      summary: 'Un post',
      params: { id: postId },
      load: fetchPost,
      map: mapPost,
      notFound: 'Post not found',
      store: (post) => ({ posts: [__CAMEL__Post(post)] }),
    }),
    endpoint({
      path: '/search/users',
      group: 'Búsqueda',
      summary: 'Perfiles por nombre',
      params: { q: param.query('Texto a buscar', '__EXAMPLE__') },
      load: ({ q }) => searchUsers({ query: q }),
      map: (users, { q }) => mapSearchUsers(q, users),
    }),
  ],
})
