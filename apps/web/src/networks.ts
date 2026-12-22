import type { ComponentType } from 'react'
import type { SearchAdapter } from './lib/search'
import { instagramSearch } from './pages/instagram/searchAdapter'
import { InstagramSearchSection } from './pages/instagram/SearchSection'
import { tiktokSearch } from './pages/tiktok/searchAdapter'
import { TikTokSearchSection } from './pages/tiktok/SearchSection'
import { threadsSearch } from './pages/threads/searchAdapter'
import { ThreadsSearchSection } from './pages/threads/SearchSection'
import { xSearch } from './pages/x/searchAdapter'
import { XSearchSection } from './pages/x/SearchSection'

// A section of a network, in its menu and header.
export type NetworkLink = { to: string; label: string }

// Networks shown in the sidebar. Add one here when its API package exists.
export type Network = {
  id: string
  name: string
  path: string
  enabled: boolean
  // Its colour in menus, headers and cards, and a short mark that stands for it.
  color: string
  mark: string
  // What can be seen of it, in one line.
  tagline: string
  // Its sections besides its home (which is always first).
  links: NetworkLink[]
  // Base path of its endpoints in the API server; GET on it returns the catalog.
  apiBase?: string
  search?: SearchAdapter
  // Its part of the results page of the global search box (/search?q=...): a preview
  // in the "Todas" tab, and every result (`full`) in the network's own tab.
  SearchSection?: ComponentType<{ query: string; full?: boolean }>
}

export const NETWORKS: Network[] = [
  {
    id: 'threads',
    name: 'Threads',
    path: '/threads',
    enabled: true,
    color: '#7c7c7c',
    mark: '@',
    tagline: 'Perfiles, hilos con respuestas, tags y búsqueda de posts, sin sesión.',
    links: [{ to: '/threads/search', label: 'Buscar' }],
    apiBase: '/api/threads',
    search: threadsSearch,
    SearchSection: ThreadsSearchSection,
  },
  {
    id: 'instagram',
    name: 'Instagram',
    path: '/instagram',
    enabled: true,
    color: '#d62976',
    mark: 'Ig',
    tagline: 'Perfiles, posts y reels, temas populares y lugares, sin sesión.',
    links: [],
    apiBase: '/api/instagram',
    search: instagramSearch,
    SearchSection: InstagramSearchSection,
  },
  {
    id: 'x',
    name: 'X / Twitter',
    path: '/x',
    enabled: true,
    color: '#1d9bf0',
    mark: 'X',
    tagline: 'Perfiles, posts, comunidades y tendencias sin sesión; búsqueda con cuenta.',
    links: [
      { to: '/x/search', label: 'Buscar' },
      { to: '/x/trending', label: 'Tendencias' },
    ],
    apiBase: '/api/x',
    search: xSearch,
    SearchSection: XSearchSection,
  },
  {
    id: 'tiktok',
    name: 'TikTok',
    path: '/tiktok',
    enabled: true,
    color: '#fe2c55',
    mark: 'Tk',
    tagline: 'Perfiles con sus vídeos, comentarios, explorar y directos; búsqueda con cuenta.',
    links: [
      { to: '/tiktok/search', label: 'Buscar' },
      { to: '/tiktok/explore', label: 'Explorar' },
      { to: '/tiktok/live', label: 'Directos' },
    ],
    apiBase: '/api/tiktok',
    search: tiktokSearch,
    SearchSection: TikTokSearchSection,
  },
]

export const networkById = (id: string) => NETWORKS.find((network) => network.id === id)

// The network a path of the app belongs to (/x/@NASA → X), if any.
export const networkOfPath = (pathname: string) =>
  NETWORKS.find((network) => pathname === network.path || pathname.startsWith(`${network.path}/`))
