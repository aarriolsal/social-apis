import { instagram } from './instagram'
import { telegram } from './telegram'
import { threads } from './threads'
import { tiktok } from './tiktok'
import type { NetworkDefinition, NetworkLink } from './types'
import { x } from './x'

export type { FoundProfile, NetworkDefinition, NetworkLink, SearchContext } from './types'
export { UPCOMING, type UpcomingNetwork } from './upcoming'

// The networks of the app, in the order of the menu. To add one, write its folder
// (see docs/ADDING_A_NETWORK.md) and add it here.
const DEFINITIONS: NetworkDefinition[] = [threads, instagram, x, tiktok, telegram]

// A network with the paths that follow from its id.
export type Network = NetworkDefinition & {
  // Its pages: /<id>
  path: string
  // Its endpoints in the API server; GET on it returns their catalog.
  apiBase: string
}

export const NETWORKS: Network[] = DEFINITIONS.map((definition) => ({
  ...definition,
  path: `/${definition.id}`,
  apiBase: `/api/${definition.id}`,
}))

export const networkById = (id: string) => NETWORKS.find((network) => network.id === id)

// The network a path of the app belongs to (/x/@NASA → X), if any.
export const networkOfPath = (pathname: string) =>
  NETWORKS.find((network) => pathname === network.path || pathname.startsWith(`${network.path}/`))

// A network's tabs, in order: its home («Para ti»), its sections and «Perfil».
export const networkTabs = (network: Network): NetworkLink[] => [
  { to: network.path, label: network.name },
  ...(network.sections ?? []),
  { to: `${network.path}/perfil`, label: 'Perfil' },
]

// Whether `pathname` is one of the network's tabs (not a profile, post or search inside it).
export const isNetworkTab = (network: Network, pathname: string) =>
  networkTabs(network).some((tab) => tab.to === pathname.replace(/\/$/, ''))

// The names of some networks, as a list in Spanish: «X, Threads e Instagram».
export const listNames = (networks: Pick<NetworkDefinition, 'name'>[]) => {
  const names = networks.map((network) => network.name)
  if (names.length < 2) return names.join('')
  const last = names[names.length - 1]
  return `${names.slice(0, -1).join(', ')} ${/^[iI]/.test(last) || /^[hH]i/.test(last) ? 'e' : 'y'} ${last}`
}
