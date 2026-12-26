// The app's networks, as the rest of the web looks them up. networks/index.ts registers them
// once, when it loads; this file never imports a network, so the shared components can find
// one (when they render) without depending on any of them, and no import goes round in a
// circle (a network → components/library → the list of networks → that network).

import { networkPermission } from '@social-apis/core'
import { may } from '../lib/access'
import { appConfig } from '../lib/config'
import { language } from '../lib/i18n'
import type { NetworkDefinition, NetworkLink } from './types'

// A network with the paths that follow from its id.
export type Network = NetworkDefinition & {
  // Its pages: /<id>
  path: string
  // Its endpoints in the API server; GET on it returns their catalog.
  apiBase: string
}

let all: Network[] = []

export const registerNetworks = (definitions: NetworkDefinition[]) => {
  all = definitions.map((definition) => ({ ...definition, path: `/${definition.id}`, apiBase: `/api/${definition.id}` }))
}

// The ones an administrator turned off, and those the user's role doesn't allow, are left out
// everywhere (menu, searches, home…); their pages say so instead.
const isDisabled = (network: Network) => appConfig().disabled_networks.includes(network.id)
const isAllowed = (network: Network) => may(networkPermission(network.id))

export const everyNetwork = () => all
export const visibleNetworks = () => all.filter((network) => !isDisabled(network) && isAllowed(network))
export const disabledNetworks = () => all.filter(isDisabled)
export const forbiddenNetworks = () => all.filter((network) => !isDisabled(network) && !isAllowed(network))

export const networkById = (id: string) => visibleNetworks().find((network) => network.id === id)
// Also the ones turned off (the administration shows them all).
export const anyNetworkById = (id: string) => all.find((network) => network.id === id)

// The network a path of the app belongs to (/x/@NASA → X), if any.
export const networkOfPath = (pathname: string) =>
  visibleNetworks().find((network) => pathname === network.path || pathname.startsWith(`${network.path}/`))

// A network's tabs, in order: its home («Siguiendo»), its sections and «Perfil».
export const networkTabs = (network: Network): NetworkLink[] => [{ to: network.path, label: network.name }, ...(network.sections ?? [])]

// Whether `pathname` is one of the network's tabs (not a profile, post or search inside it).
export const isNetworkTab = (network: Network, pathname: string) =>
  networkTabs(network).some((tab) => tab.to === pathname.replace(/\/$/, ''))

// The names of some networks, as a list: «X, Threads e Instagram» / «X, Threads and Instagram»
// (Intl knows each language's rules, like the Spanish «e» before «i»).
export const listNames = (networks: Pick<NetworkDefinition, 'name'>[]) =>
  new Intl.ListFormat(language(), { type: 'conjunction' }).format(networks.map((network) => network.name))
