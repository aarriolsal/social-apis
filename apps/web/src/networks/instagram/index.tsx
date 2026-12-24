import type { InstagramPopular, InstagramSearchUsers } from '@social-apis/instagram/api-types'
import { source } from '../../lib/sources'
import type { NetworkDefinition } from '../types'
import './styles.css'
import { instagramApi } from './api'
import { instagramEntry, instagramFeed } from './feed'
import { popularSlug } from './links'
import { InstagramLocationPage } from './Location'
import { InstagramPopularPage } from './Popular'
import { InstagramPostPage } from './Post'
import { InstagramProfilePage } from './Profile'
import { instagramSearch } from './searchAdapter'
import { INSTAGRAM_LINKS } from './shared'

export const instagram: NetworkDefinition = {
  id: 'instagram',
  name: 'Instagram',
  color: '#d62976',
  tagline: 'Perfiles, posts y reels, temas populares y lugares, sin sesión.',
  routes: [
    { path: 'p/:code', element: <InstagramPostPage /> },
    { path: 'popular/:keyword', element: <InstagramPopularPage /> },
    { path: 'locations/:id', element: <InstagramLocationPage /> },
    { path: ':handle', element: <InstagramProfilePage /> },
  ],
  examples: [
    { to: '/instagram/@midu.dev', label: '@midu.dev' },
    { to: '/instagram/@nasa', label: '@nasa' },
    { to: '/instagram/p/DhGSoV5DadM', label: 'Un carrusel' },
    { to: '/instagram/popular/otan', label: 'Populares: otan' },
    { to: '/instagram/popular/inteligencia-artificial', label: 'Populares: inteligencia artificial' },
  ],
  search: instagramSearch,
  textLinks: INSTAGRAM_LINKS,
  feed: instagramFeed,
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
      if (!slug) return { unavailable: `no tiene reels populares para «${query}».` }
      return source(instagramApi.popular(slug), (data: InstagramPopular) => data.reels.map((reel) => instagramEntry(reel)), {
        emptyOn404: [],
      })
    },
    postsLabel: 'Reels populares',
    more: (query) => ({
      to: `/instagram/popular/${encodeURIComponent(popularSlug(query))}`,
      label: 'Abrir la página del tema en Instagram',
    }),
    accountGroup: 'meta',
  },
  account: {
    unlocks: 'De momento nada: todo lo de Instagram funciona sin sesión. Puedes dejarla conectada para lo que se añada.',
    login: 'https://www.instagram.com/accounts/login/',
  },
}
