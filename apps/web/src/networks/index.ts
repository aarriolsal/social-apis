import { instagram } from './instagram'
import { disabledNetworks, everyNetwork, forbiddenNetworks, registerNetworks, visibleNetworks } from './registry'
import { telegram } from './telegram'
import { threads } from './threads'
import { tiktok } from './tiktok'
import { x } from './x'

export type { FoundProfile, NetworkDefinition, NetworkLink, SearchContext } from './types'
export { UPCOMING, type UpcomingNetwork } from './upcoming'
export { anyNetworkById, isNetworkTab, listNames, networkById, networkOfPath, networkTabs, type Network } from './registry'

// The networks of the app, in the order of the menu. To add one, write its folder
// (see docs/ADDING_A_NETWORK.md) and add it here.
registerNetworks([threads, instagram, x, tiktok, telegram])

// Those the user sees (not turned off, allowed by their role).
export const NETWORKS = visibleNetworks()
// Their pages say why they're not there.
export const DISABLED_NETWORKS = disabledNetworks()
export const FORBIDDEN_NETWORKS = forbiddenNetworks()
// Every network, also those turned off or not allowed (the administration shows them all).
export const EVERY_NETWORK = everyNetwork()
