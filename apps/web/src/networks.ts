// Networks shown in the sidebar. Add one here when its API package exists.
export type Network = {
  id: string
  name: string
  path: string
  enabled: boolean
}

export const NETWORKS: Network[] = [
  { id: 'threads', name: 'Threads', path: '/threads', enabled: true },
  { id: 'instagram', name: 'Instagram', path: '/instagram', enabled: false },
  { id: 'twitter', name: 'X / Twitter', path: '/twitter', enabled: false },
]
