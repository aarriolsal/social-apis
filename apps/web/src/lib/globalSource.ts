import { NETWORKS } from '../networks'
import { globalSearch } from './globalSearch'
import { networkSource, type SearchSource } from './search'

// The search box of every network at once. Created once: SmartSearch reruns its
// suggestions when `source` changes.
export const GLOBAL_SEARCH = globalSearch(NETWORKS)

// The search box of one network, also created once per network.
const sources = new Map<string, SearchSource>()
export const networkSearch = (id: string): SearchSource | undefined => {
  const network = NETWORKS.find((item) => item.id === id)
  if (!network?.search) return undefined
  if (!sources.has(id)) sources.set(id, networkSource(network.search))
  return sources.get(id)
}
