import type { __PASCAL__SearchUsers } from '@social-apis/__ID__/api-types'
import { source } from '../../lib/sources'
import type { NetworkDefinition } from '../types'
import { __CAMEL__Api } from './api'
import { __CAMEL__Feed } from './feed'
import { __UPPER___LINKS } from './links'
import { __CAMEL__Post, __CAMEL__Profile } from './pages'
import { __CAMEL__Search } from './searchAdapter'

// __NAME__ in the app: what the rest reads of it (see networks/types.ts for every field).
export const __CAMEL__: NetworkDefinition = {
  id: '__ID__',
  name: '__NAME__',
  color: '__COLOR__',
  tagline: '__TAGLINE__',
  // `media`: photos and videos first (a grid of pictures, the post's media big); `text`: posts
  // to read (a list of posts, the conversation around a post).
  type: '__TYPE__',__GRID__
  profile: __CAMEL__Profile,
  post: __CAMEL__Post,
  // Its other pages (its home, profile and post pages are added by the app).
  routes: [],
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
