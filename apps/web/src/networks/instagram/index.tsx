import type { InstagramPopular, InstagramSearchUsers } from '@social-apis/instagram/api-types'
import { source } from '../../lib/sources'
import type { NetworkDefinition } from '../types'
import './styles.css'
import { instagramApi } from './api'
import { instagramComments, instagramEntry, instagramFeed } from './feed'
import { popularSlug } from './links'
import { InstagramLocationPage } from './Location'
import { InstagramPopularPage } from './Popular'
import { instagramPost, instagramProfile } from './pages'
import { instagramSearch } from './searchAdapter'
import { INSTAGRAM_LINKS } from './shared'
import { t } from '../../lib/i18n'

export const instagram: NetworkDefinition = {
  id: 'instagram',
  name: 'Instagram',
  color: '#d62976',
  tagline: t('instagram.tagline'),
  type: 'media',
  grid: 'square',
  profile: instagramProfile,
  post: instagramPost,
  routes: [
    { path: 'popular/:keyword', element: <InstagramPopularPage /> },
    { path: 'locations/:id', element: <InstagramLocationPage /> },
  ],
  examples: [
    { to: '/instagram/@midu.dev', label: '@midu.dev' },
    { to: '/instagram/@nasa', label: '@nasa' },
    { to: '/instagram/p/DhGSoV5DadM', label: t('instagram.aCarousel') },
    { to: '/instagram/popular/otan', label: t('instagram.popularExample', { topic: 'otan' }) },
    { to: '/instagram/popular/inteligencia-artificial', label: t('instagram.popularExample', { topic: 'inteligencia artificial' }) },
  ],
  search: instagramSearch,
  textLinks: INSTAGRAM_LINKS,
  feed: instagramFeed,
  comments: instagramComments,
  find: {
    // Instagram finds profiles through Threads' search (the same accounts).
    profiles: (query) =>
      source(instagramApi.searchUsers(query), (data: InstagramSearchUsers) =>
        data.profiles.map((profile) => ({
          username: profile.username,
          name: profile.full_name,
          bio: profile.biography,
          verified: Boolean(profile.is_verified),
          avatar: profile.profile_pic_url,
        })),
      ),
    // Without login there is no post search: the word's popular reels stand in.
    posts: (query) => {
      const slug = popularSlug(query)
      if (!slug) return { unavailable: t('instagram.noPopularFor', { query }) }
      return source(instagramApi.popular(slug), (data: InstagramPopular) => data.reels.map((reel) => instagramEntry(reel)), {
        emptyOn404: [],
      })
    },
    postsLabel: t('instagram.popularReels'),
    accountGroup: 'meta',
  },
  account: {
    unlocks: t('instagram.unlocks'),
    login: 'https://www.instagram.com/accounts/login/',
  },
}
