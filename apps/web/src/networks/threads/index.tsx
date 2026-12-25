import type { ThreadsSearchPosts, ThreadsSearchProfiles } from '@social-apis/threads/api-types'
import { source } from '../../lib/sources'
import type { NetworkDefinition } from '../types'
import './styles.css'
import { threadsApi } from './api'
import { threadsEntry, threadsFeed } from './feed'
import { THREADS_LINKS } from './links'
import { threadsPost, threadsProfile } from './pages'
import { threadsSearch } from './searchAdapter'
import { ThreadsTagPage } from './Tag'
import { t } from '../../lib/i18n'

export const threads: NetworkDefinition = {
  id: 'threads',
  name: 'Threads',
  color: '#7c7c7c',
  tagline: t('threads.tagline'),
  type: 'text',
  profile: threadsProfile,
  post: threadsPost,
  routes: [{ path: 'tag/:tag', element: <ThreadsTagPage /> }],
  examples: [
    { to: '/threads/@zuck', label: '@zuck' },
    { to: '/threads/@mosseri', label: '@mosseri' },
    { to: '/threads/tag/otan', label: '#otan' },
    { to: '/threads/tag/javascript', label: '#javascript' },
    { to: '/threads/post/DhJACmWiP3Y', label: t('net.postWithReplies') },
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
    postsLabel: t('threads.threads'),
    accountGroup: 'meta',
  },
  account: {
    unlocks: t('threads.unlocks'),
    login: 'https://www.threads.com/login',
  },
}
