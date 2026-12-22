import type { ComponentType } from 'react'
import type { FeedLoader } from './lib/feed'
import type { SearchAdapter } from './lib/search'
import { instagramSearch } from './pages/instagram/searchAdapter'
import { instagramFeed } from './pages/instagram/feed'
import { InstagramSearchSection } from './pages/instagram/SearchSection'
import { tiktokSearch } from './pages/tiktok/searchAdapter'
import { tiktokFeed } from './pages/tiktok/feed'
import { TikTokSearchSection } from './pages/tiktok/SearchSection'
import { threadsSearch } from './pages/threads/searchAdapter'
import { threadsFeed } from './pages/threads/feed'
import { ThreadsSearchSection } from './pages/threads/SearchSection'
import { xSearch } from './pages/x/searchAdapter'
import { xFeed } from './pages/x/feed'
import { XSearchSection } from './pages/x/SearchSection'

// A section of a network, in its menu and header.
export type NetworkLink = { to: string; label: string }

// Networks shown in the sidebar. Add one here when its API package exists.
export type Network = {
  id: string
  name: string
  path: string
  enabled: boolean
  // Its colour for accents in menus, bars and cards. Its icon is public/networks/<id>.png.
  color: string
  // What can be seen of it, in one line.
  tagline: string
  // Its tabs between its home («Para ti», under its logo) and «Perfil»: trends, then live.
  links: NetworkLink[]
  // Base path of its endpoints in the API server; GET on it returns the catalog.
  apiBase?: string
  search?: SearchAdapter
  // Its part of the results page of the global search box (/search?q=...): a preview
  // in the "Todas" tab, and every result (`full`) in the network's own tab.
  SearchSection?: ComponentType<{ query: string; full?: boolean }>
  // What a followed profile, tag… has published, for «Para ti».
  feed?: FeedLoader
}

export const NETWORKS: Network[] = [
  {
    id: 'threads',
    name: 'Threads',
    path: '/threads',
    enabled: true,
    color: '#7c7c7c',
    tagline: 'Perfiles, hilos con respuestas, tags y búsqueda de posts, sin sesión.',
    links: [],
    apiBase: '/api/threads',
    search: threadsSearch,
    SearchSection: ThreadsSearchSection,
    feed: threadsFeed,
  },
  {
    id: 'instagram',
    name: 'Instagram',
    path: '/instagram',
    enabled: true,
    color: '#d62976',
    tagline: 'Perfiles, posts y reels, temas populares y lugares, sin sesión.',
    links: [],
    apiBase: '/api/instagram',
    search: instagramSearch,
    SearchSection: InstagramSearchSection,
    feed: instagramFeed,
  },
  {
    id: 'x',
    name: 'X / Twitter',
    path: '/x',
    enabled: true,
    color: '#1d9bf0',
    tagline: 'Perfiles, posts, artículos, comunidades, tendencias por país, directos y deportes sin sesión; búsqueda con cuenta.',
    links: [
      { to: '/x/trending', label: 'Tendencias' },
      { to: '/x/sports', label: 'Deportes' },
    ],
    apiBase: '/api/x',
    search: xSearch,
    SearchSection: XSearchSection,
    feed: xFeed,
  },
  {
    id: 'tiktok',
    name: 'TikTok',
    path: '/tiktok',
    enabled: true,
    color: '#fe2c55',
    tagline: 'Perfiles con sus vídeos, comentarios, explorar y directos; búsqueda con cuenta.',
    links: [
      { to: '/tiktok/explore', label: 'Tendencias' },
      { to: '/tiktok/live', label: 'Directos' },
    ],
    apiBase: '/api/tiktok',
    search: tiktokSearch,
    SearchSection: TikTokSearchSection,
    feed: tiktokFeed,
  },
]

export const networkById = (id: string) => NETWORKS.find((network) => network.id === id)

// The network a path of the app belongs to (/x/@NASA → X), if any.
export const networkOfPath = (pathname: string) =>
  NETWORKS.find((network) => pathname === network.path || pathname.startsWith(`${network.path}/`))

// A network's tabs, in order: its home («Para ti»), its sections and «Perfil».
export const networkTabs = (network: Network): NetworkLink[] => [
  { to: network.path, label: network.name },
  ...network.links,
  { to: `${network.path}/perfil`, label: 'Perfil' },
]

// Whether `pathname` is one of the network's tabs (not a profile, post or search inside it).
export const isNetworkTab = (network: Network, pathname: string) =>
  networkTabs(network).some((tab) => tab.to === pathname.replace(/\/$/, ''))
