import type { ThreadsSearchPosts, ThreadsSearchProfiles } from '@social-apis/threads/api-types'
import { source } from '../../lib/sources'
import type { NetworkDefinition } from '../types'
import './styles.css'
import { threadsApi } from './api'
import { threadsEntry, threadsFeed } from './feed'
import { THREADS_LINKS } from './links'
import { ThreadsPostPage } from './Post'
import { ThreadsProfilePage } from './Profile'
import { ThreadsSearchPage } from './Search'
import { threadsSearch } from './searchAdapter'
import { ThreadsTagPage } from './Tag'

export const threads: NetworkDefinition = {
  id: 'threads',
  name: 'Threads',
  color: '#7c7c7c',
  tagline: 'Perfiles, hilos con respuestas, tags y búsqueda de posts, sin sesión.',
  routes: [
    { path: 'search', element: <ThreadsSearchPage /> },
    { path: 'tag/:tag', element: <ThreadsTagPage /> },
    { path: 'post/:code', element: <ThreadsPostPage /> },
    { path: ':handle', element: <ThreadsProfilePage /> },
  ],
  examples: [
    { to: '/threads/@zuck', label: '@zuck' },
    { to: '/threads/@mosseri', label: '@mosseri' },
    { to: '/threads/tag/otan', label: '#otan' },
    { to: '/threads/tag/javascript', label: '#javascript' },
    { to: '/threads/post/DhJACmWiP3Y', label: 'Un post con respuestas' },
    { to: '/threads/search?q=inteligencia%20artificial', label: '«inteligencia artificial»' },
  ],
  search: threadsSearch,
  textLinks: THREADS_LINKS,
  feed: threadsFeed,
  find: {
    profiles: (query) =>
      source(threadsApi.searchUsers(query), (data: ThreadsSearchProfiles) =>
        data.profiles.map((profile) => ({
          username: profile.username,
          name: profile.full_name,
          bio: profile.biography,
          verified: Boolean(profile.is_verified),
          avatar: profile.profile_pic_url,
        })),
      ),
    posts: (query, { kind }) =>
      source(threadsApi.search(query, kind === 'latest' ? 'recent' : undefined), (data: ThreadsSearchPosts) =>
        data.threads.map((post) => threadsEntry(post)),
      ),
    postsLabel: 'Hilos',
    more: (query) => ({
      to: `/threads/search?q=${encodeURIComponent(query)}`,
      label: 'Recientes, perfiles y tags en la búsqueda de Threads',
    }),
    accountGroup: 'meta',
  },
  account: {
    unlocks: 'De momento nada: todo lo de Threads funciona sin sesión. Puedes dejarla conectada para lo que se añada.',
    login: 'https://www.threads.com/login',
  },
}
