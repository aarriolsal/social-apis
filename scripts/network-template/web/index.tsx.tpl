import type { __PASCAL__SearchUsers } from '@social-apis/__ID__/api-types'
import { source } from '../../lib/sources'
import type { NetworkDefinition } from '../types'
import { __CAMEL__Api } from './api'
import { __CAMEL__Feed } from './feed'
import { __UPPER___LINKS } from './links'
import { __PASCAL__PostPage } from './Post'
import { __PASCAL__ProfilePage } from './Profile'
import { __CAMEL__Search } from './searchAdapter'

// __NAME__ in the app: what the rest reads of it (see networks/types.ts for every field).
export const __CAMEL__: NetworkDefinition = {
  id: '__ID__',
  name: '__NAME__',
  color: '__COLOR__',
  tagline: '__TAGLINE__',
  routes: [
    { path: 'post/:id', element: <__PASCAL__PostPage /> },
    // The profile, the last: /__ID__/@name
    { path: ':handle', element: <__PASCAL__ProfilePage /> },
  ],
  examples: [{ to: '/__ID__/@__EXAMPLE__', label: '@__EXAMPLE__' }],
  search: __CAMEL__Search,
  textLinks: __UPPER___LINKS,
  feed: __CAMEL__Feed,
  find: {
    profiles: (query) =>
      source(__CAMEL__Api.searchUsers(query), (data: __PASCAL__SearchUsers) =>
        data.users.map((user) => ({ username: user.username, name: user.name, bio: user.bio, verified: false, avatar: user.avatar_url })),
      ),
    // Without a search of posts of its own: none (fill in if it has one).
    posts: () => ({ unavailable: '__NAME__ no tiene búsqueda de publicaciones aquí' }),
    postsLabel: 'Posts',
  },__WEB_ACCOUNT__
}
