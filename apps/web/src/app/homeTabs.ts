import { NETWORKS } from '../networks'
import { t } from '../lib/i18n'
import { useAllLibrary } from '../lib/library'
import type { Tab } from '../lib/useTab'

export type HomeTab = 'following' | 'explore' | 'networks' | 'trends' | 'live'

export const homeNetworks = () => NETWORKS.map((network) => network.id)

// Whether anything is followed, in any network: then the home page leads with «Siguiendo».
export const useFollowsAnything = () => useAllLibrary(homeNetworks(), 'favorites').length > 0

// The home page's tabs; the first one is the default (no ?tab= in the URL). «Explorar»,
// «Tendencias» and «Directos» only if some network has them.
export const homeTabs = (following: boolean): Tab<HomeTab>[] => {
  const discover: Tab<HomeTab>[] = [
    ...(NETWORKS.some((network) => network.useExplore) ? [{ id: 'explore', label: t('homeTabs.explore') } as const] : []),
    ...(NETWORKS.some((network) => network.trends) ? [{ id: 'trends', label: t('homeTabs.trends') } as const] : []),
    ...(NETWORKS.some((network) => network.live) ? [{ id: 'live', label: t('homeTabs.live') } as const] : []),
  ]
  const networks: Tab<HomeTab> = { id: 'networks', label: t('homeTabs.networks') }
  return following ? [{ id: 'following', label: t('homeTabs.following') }, ...discover, networks] : [networks, ...discover]
}
