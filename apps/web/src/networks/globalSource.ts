import { NETWORKS, type Network } from '.'
import { globalSearch } from './globalSearch'
import { networkSource, type SearchSource } from '../lib/search'
import { ALL_NETWORKS } from '../lib/library'

// Search boxes are created once each: SmartSearch reruns its suggestions when its
// `source` changes. Created on first use, not when this module loads (the networks'
// modules may still be loading then).
let global: SearchSource | null = null
const sources = new Map<string, SearchSource>()

// The search box of every network at once.
export const globalSearchSource = () =>
  (global ??= {
    ...globalSearch(NETWORKS),
    history: [...NETWORKS.map((network) => network.id), ALL_NETWORKS],
    historyLabel: (id) => NETWORKS.find((network) => network.id === id)?.name,
  })

// The search box of one network.
export const networkSearch = (network: Network): SearchSource => {
  const kept = sources.get(network.id)
  if (kept) return kept
  const source = { ...networkSource(network.search), history: [network.id] }
  sources.set(network.id, source)
  return source
}
