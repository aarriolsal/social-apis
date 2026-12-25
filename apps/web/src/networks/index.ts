import { instagram } from './instagram'
import { telegram } from './telegram'
import { threads } from './threads'
import { tiktok } from './tiktok'
import type { NetworkDefinition, NetworkLink } from './types'
import { x } from './x'
import { networkPermission } from '@social-apis/core'
import { may } from '../lib/access'
import { appConfig } from '../lib/config'
import { language } from '../lib/i18n'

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

const ALL: Network[] = DEFINITIONS.map((definition) => ({
  ...definition,
  path: `/${definition.id}`,
  apiBase: `/api/${definition.id}`,
}))

// The ones an administrator turned off, and those the user's role doesn't allow, are left out
// everywhere (menu, searches, home…).
const disabled = appConfig().disabled_networks
const allowed = (network: Network) => may(networkPermission(network.id))
export const NETWORKS: Network[] = ALL.filter((network) => !disabled.includes(network.id) && allowed(network))
// Their pages say so instead.
export const DISABLED_NETWORKS: Network[] = ALL.filter((network) => disabled.includes(network.id))
export const FORBIDDEN_NETWORKS: Network[] = ALL.filter((network) => !disabled.includes(network.id) && !allowed(network))

export const networkById = (id: string) => NETWORKS.find((network) => network.id === id)
// Every network, also those turned off or not allowed (the administration shows them all).
export const EVERY_NETWORK: Network[] = ALL

// Also the ones turned off (the administration shows them all).
export const anyNetworkById = (id: string) => ALL.find((network) => network.id === id)

// The network a path of the app belongs to (/x/@NASA → X), if any.
export const networkOfPath = (pathname: string) =>
  NETWORKS.find((network) => pathname === network.path || pathname.startsWith(`${network.path}/`))

// A network's tabs, in order: its home («Siguiendo»), its sections and «Perfil».
export const networkTabs = (network: Network): NetworkLink[] => [{ to: network.path, label: network.name }, ...(network.sections ?? [])]

// Whether `pathname` is one of the network's tabs (not a profile, post or search inside it).
export const isNetworkTab = (network: Network, pathname: string) =>
  networkTabs(network).some((tab) => tab.to === pathname.replace(/\/$/, ''))

// The names of some networks, as a list in Spanish: «X, Threads e Instagram».
// «A, B y C» / «A, B and C»: Intl knows each language's rules (Spanish «e» before «i»).
const names = new Intl.ListFormat(language(), { type: 'conjunction' })
export const listNames = (networks: Pick<NetworkDefinition, 'name'>[]) => names.format(networks.map((network) => network.name))
