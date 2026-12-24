import type { XSearch, XSearchUsers } from '@social-apis/x/api-types'
import { source } from '../../lib/sources'
import type { NetworkDefinition } from '../types'
import './styles.css'
import { xApi } from './api'
import { XCommunityPage } from './Community'
import { XExplorePage } from './Explore'
import { useXExplore } from './exploreFeed'
import { xEntry, xComments, xFeed } from './feed'
import { XBroadcastPage, XSpacePage } from './Live'
import { XPostPage } from './Post'
import { XProfilePage } from './Profile'
import { xSearch } from './searchAdapter'
import { X_LINKS } from './shared'
import { XSportsPage } from './Sports'
import { XTrendingPage } from './Trending'
import { GLOBAL_LANGUAGE, trendingPosts, trendingSource, useXTrendGroups, xTrendSources } from './trends'

export const x: NetworkDefinition = {
  id: 'x',
  name: 'X / Twitter',
  color: '#1d9bf0',
  tagline: 'Perfiles, posts, artículos, comunidades, tendencias por país, directos y deportes sin sesión; búsqueda con cuenta.',
  sections: [
    { to: '/x/explore', label: 'Explorar' },
    { to: '/x/trending', label: 'Tendencias' },
    { to: '/x/sports', label: 'Deportes' },
  ],
  routes: [
    { path: 'explore', element: <XExplorePage /> },
    { path: 'trending', element: <XTrendingPage /> },
    { path: 'sports', element: <XSportsPage /> },
    { path: 'status/:id', element: <XPostPage /> },
    { path: 'communities/:id', element: <XCommunityPage /> },
    { path: 'broadcasts/:id', element: <XBroadcastPage /> },
    { path: 'spaces/:id', element: <XSpacePage /> },
    { path: ':handle', element: <XProfilePage /> },
  ],
  examples: [
    { to: '/x/@midudev', label: '@midudev' },
    { to: '/x/@NASA', label: '@NASA' },
    { to: '/x/status/1585341984679469056', label: 'Un post' },
    { to: '/x/communities/1493446837214187523', label: 'Comunidad: Build in Public' },
  ],
  search: xSearch,
  textLinks: X_LINKS,
  feed: xFeed,
  comments: xComments,
  find: {
    // With the account, X's people search; without login X only says whether an @name exists.
    profiles: (query, { account }) =>
      account === null
        ? null
        : account
          ? source(xApi.search(query.replace(/^@/, ''), 'people'), (data: XSearch) =>
              data.users.map((user) => ({
                username: user.username,
                name: user.name,
                bio: user.bio,
                verified: user.is_verified,
                avatar: user.avatar_url,
              })),
            )
          : source(xApi.searchUsers(query), (data: XSearchUsers) =>
              data.profiles.map((profile) => ({
                username: profile.username,
                name: profile.name,
                bio: profile.bio,
                verified: profile.is_verified,
                avatar: profile.avatar_url,
              })),
            ),
    // Searching needs an account; without one, its trends can be read by topic.
    posts: (query, { account, kind }) => {
      if (account === null) return null
      if (account)
        return source(xApi.search(query, kind), (data: XSearch) => data.posts.map((post) => xEntry(post)), {
          next: (data: XSearch) => (data.next_cursor ? xApi.search(query, kind, data.next_cursor) : null),
        })
      return source(xApi.trending('week', 'es', { topic: query }), trendingPosts, {
        note: `sin cuenta salen sus posts en tendencia esta semana sobre «${query}».`,
      })
    },
    postsLabel: 'Posts',
  },
  useExplore: useXExplore,
  trends: (period) => trendingSource(period, GLOBAL_LANGUAGE, {}),
  trendFilters: { unfiltered: 'Global Trending: lo más popular hoy en X', useGroups: useXTrendGroups, sources: xTrendSources },
  account: {
    unlocks:
      'Búsqueda y sus sugerencias, pestañas del perfil (respuestas, reposts, multimedia), todas las respuestas de un post y tendencias por tema.',
    login: 'https://x.com/i/flow/login',
  },
}
