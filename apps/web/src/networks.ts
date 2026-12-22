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

// Networks shown in the sidebar. Add one here when its API package exists.
export type Network = {
  id: string
  name: string
  path: string
  enabled: boolean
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
    apiBase: '/api/threads',
    search: threadsSearch,
    SearchSection: ThreadsSearchSection,
  },
  {
    id: 'instagram',
    name: 'Instagram',
    path: '/instagram',
    enabled: true,
    apiBase: '/api/instagram',
    search: instagramSearch,
    SearchSection: InstagramSearchSection,
  },
  {
    id: 'x',
    name: 'X / Twitter',
    path: '/x',
    enabled: true,
    apiBase: '/api/x',
    search: xSearch,
    SearchSection: XSearchSection,
  },
  {
    id: 'tiktok',
    name: 'TikTok',
    path: '/tiktok',
    enabled: true,
    apiBase: '/api/tiktok',
    search: tiktokSearch,
    SearchSection: TikTokSearchSection,
  },
]
