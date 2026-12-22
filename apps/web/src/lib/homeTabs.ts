import { NETWORKS } from '../networks'
import { useAllLibrary } from './library'
import type { Tab } from './useTab'

export type HomeTab = 'for-you' | 'networks' | 'trends' | 'live' | 'profile'

export const HOME_NETWORKS = NETWORKS.filter((network) => network.enabled).map((network) => network.id)

const FOR_YOU: Tab<HomeTab> = { id: 'for-you', label: 'Para ti' }
const NETWORKS_TAB: Tab<HomeTab> = { id: 'networks', label: 'Redes' }
const TRENDS: Tab<HomeTab> = { id: 'trends', label: 'Tendencias' }
const LIVE: Tab<HomeTab> = { id: 'live', label: 'Directos' }
const PROFILE: Tab<HomeTab> = { id: 'profile', label: 'Perfil' }

// Whether anything is followed, in any network: then the home page leads with «Para ti».
export const useFollowsAnything = () => useAllLibrary(HOME_NETWORKS, 'favorites').length > 0

// The home page's tabs; the first one is the default (no ?tab= in the URL).
export const homeTabs = (following: boolean): Tab<HomeTab>[] =>
  following ? [FOR_YOU, TRENDS, LIVE, NETWORKS_TAB, PROFILE] : [NETWORKS_TAB, FOR_YOU, TRENDS, LIVE, PROFILE]


// Whether anything of this network is followed: then it shows its tabs in the top bar.
// Until then, its tab pages open with a big search box and the tabs under it, like the home page.
export const useFollowsIn = (network: string | undefined) => useAllLibrary(network ? [network] : [], 'favorites').length > 0
