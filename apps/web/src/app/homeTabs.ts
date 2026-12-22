import { NETWORKS } from '../networks'
import { useAllLibrary } from '../lib/library'
import type { Tab } from '../lib/useTab'

export type HomeTab = 'for-you' | 'networks' | 'trends' | 'live' | 'profile'

export const homeNetworks = () => NETWORKS.map((network) => network.id)

// Whether anything is followed, in any network: then the home page leads with «Para ti».
export const useFollowsAnything = () => useAllLibrary(homeNetworks(), 'favorites').length > 0

// The home page's tabs; the first one is the default (no ?tab= in the URL). «Tendencias»
// and «Directos» only if some network has them.
export const homeTabs = (following: boolean): Tab<HomeTab>[] => {
  const discover: Tab<HomeTab>[] = [
    ...(NETWORKS.some((network) => network.trends) ? [{ id: 'trends', label: 'Tendencias' } as const] : []),
    ...(NETWORKS.some((network) => network.live) ? [{ id: 'live', label: 'Directos' } as const] : []),
  ]
  const networks: Tab<HomeTab> = { id: 'networks', label: 'Redes' }
  const profile: Tab<HomeTab> = { id: 'profile', label: 'Perfil' }
  return following ? [{ id: 'for-you', label: 'Para ti' }, ...discover, networks, profile] : [networks, ...discover, profile]
}
