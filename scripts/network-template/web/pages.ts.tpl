import type { __PASCAL__Post, __PASCAL__UserPosts } from '@social-apis/__ID__/api-types'
import { apiGet } from '../../lib/api'
import { definePost, defineProfile } from '../types'
import { __CAMEL__Api } from './api'
import { __CAMEL__Entry } from './feed'

// Its profile page (/__ID__/@name), in the shape of its type (__TYPE__): what the header says and
// its tabs, each a list of posts page after page (see NetworkProfile in networks/types.ts).
export const __CAMEL__Profile = defineProfile<__PASCAL__UserPosts>({
  path: __CAMEL__Api.posts,
  view: ({ user }) => ({
    username: user.username,
    name: user.name ?? user.username,
    avatar: user.avatar_url,
    verified: false,
    bio: user.bio,
    stats: [{ value: user.followers, label: 'seguidores' }],
    url: user.url,
  }),
  useTabs: (answer) => [
    {
      id: 'posts',
      label: 'Publicaciones',
      path: __CAMEL__Api.posts(answer.user.username),
      // Its posts come with the profile; a network that pages gives `next` too.
      load: async () => ({ entries: answer.posts.map(__CAMEL__Entry) }),
      empty: 'Este perfil no tiene publicaciones.',
    },
  ],
  notFound: (username) => `__NAME__ no tiene un perfil público @${username}.`,
})

// Its posts' page: the post, its comments beside it (its entry's loadComments) and more of its
// author under them (see NetworkPost in networks/types.ts).
export const __CAMEL__Post = definePost<__PASCAL__Post>({
  route: 'post/:id',
  path: ({ id }) => (id ? __CAMEL__Api.post(id) : null),
  view: (post) => ({ entry: __CAMEL__Entry(post), key: post.id, details: { url: post.url } }),
  notFound: '__NAME__ no tiene este post: puede que se haya borrado.',
  more: (post) => [
    {
      title: `Más de @${post.author.username}`,
      path: __CAMEL__Api.posts(post.author.username),
      load: async (signal) => ({
        entries: (await apiGet<__PASCAL__UserPosts>(__CAMEL__Api.posts(post.author.username), signal)).posts.map(__CAMEL__Entry),
      }),
    },
  ],
})
