import { NETWORKS, type Network } from '../networks'
import { globalSearch } from './globalSearch'
import { networkSource, type SearchSource } from '../lib/search'

// Search boxes are created once each: SmartSearch reruns its suggestions when its
// `source` changes. Created on first use, not when this module loads (the networks'
// modules may still be loading then).
let global: SearchSource | null = null
const sources = new Map<string, SearchSource>()

// The search box of every network at once.
export const globalSearchSource = () => (global ??= globalSearch(NETWORKS))

// The search box of one network.
export const networkSearch = (network: Network): SearchSource => {
  if (!sources.has(network.id)) sources.set(network.id, networkSource(network.search))
  return sources.get(network.id)!
}
