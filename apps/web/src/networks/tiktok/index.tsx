import { TikTokDiscover, TikTokDiscoverPage } from './Discover'
import type { TikTokProfile, TikTokSearch } from '@social-apis/tiktok/api-types'
import { source } from '../../lib/sources'
import type { FoundProfile, NetworkDefinition } from '../types'
import './styles.css'
import { tiktokApi } from './api'
import { TikTokExplorePage } from './Explore'
import { useTikTokExplore } from './exploreFeed'
import { tiktokEntry, tiktokFeed } from './feed'
import { LiveRooms, TikTokLivePage } from './Live'
import { TikTokPlaylistPage } from './Playlist'
import { TikTokProfilePage } from './Profile'
import { tiktokSearch } from './searchAdapter'
import { archiveTrends } from './trends'
import { TIKTOK_LINKS } from './shared'
import { TikTokVideoPage } from './Video'

const USERNAME = /^[A-Za-z0-9_.]{2,40}$/

const found = (user: TikTokProfile | TikTokSearch['users'][number]): FoundProfile => ({
  username: user.username,
  name: user.name,
  bio: user.bio,
  verified: user.is_verified,
  avatar: user.avatar_url,
})

export const tiktok: NetworkDefinition = {
  id: 'tiktok',
  name: 'TikTok',
  color: '#fe2c55',
  tagline: 'Perfiles con sus vídeos, comentarios, explorar y directos; búsqueda con cuenta.',
  sections: [
    { to: '/tiktok/discover', label: 'Explorar' },
    { to: '/tiktok/explore', label: 'Tendencias' },
    { to: '/tiktok/live', label: 'Directos' },
  ],
  routes: [
    { path: 'discover', element: <TikTokDiscoverPage /> },
    { path: 'explore', element: <TikTokExplorePage /> },
    { path: 'live', element: <TikTokLivePage /> },
    { path: 'video/:id', element: <TikTokVideoPage /> },
    { path: 'playlist/:id', element: <TikTokPlaylistPage /> },
    { path: ':handle', element: <TikTokProfilePage /> },
  ],
  examples: [
    { to: '/tiktok/@nasa', label: '@nasa' },
    { to: '/tiktok/@tiktok', label: '@tiktok' },
    { to: '/tiktok/@natgeo', label: '@natgeo' },
  ],
  search: tiktokSearch,
  textLinks: TIKTOK_LINKS,
  feed: tiktokFeed,
  find: {
    // With an account, people and videos come from one search (one request for both
    // columns); without one, only the account whose @name is what was typed.
    profiles: (query, { account }) => {
      if (account === null) return null
      if (account) return source(tiktokApi.search(query, 'top'), (data: TikTokSearch) => data.users.map(found))
      const username = query.replace(/^@/, '')
      if (!USERNAME.test(username)) return { unavailable: 'sin cuenta solo se encuentra un @nombre exacto.' }
      return source(tiktokApi.user(username), (data: TikTokProfile) => [found(data)], { emptyOn404: [] })
    },
    posts: (query, { account, kind }) => {
      if (account === null) return null
      if (!account) return { unavailable: 'sin cuenta no deja buscar vídeos.' }
      const type = kind === 'top' ? 'top' : 'videos'
      return source(tiktokApi.search(query, type), (data: TikTokSearch) => data.videos.map((video) => tiktokEntry(video)), {
        next: (data: TikTokSearch) => (data.next_cursor ? tiktokApi.search(query, type, data.next_cursor) : null),
      })
    },
    postsLabel: 'Vídeos',
  },
  trends: archiveTrends,
  live: { Rooms: LiveRooms, path: tiktokApi.live() },
  homeFeed: TikTokDiscover,
  useExplore: useTikTokExplore,
  account: { unlocks: 'Búsqueda de vídeos y usuarios en TikTok (lo demás funciona sin cuenta).', login: 'https://www.tiktok.com/login' },
}
