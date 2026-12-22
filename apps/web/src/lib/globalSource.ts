import { NETWORKS } from '../networks'
import { globalSearch } from './globalSearch'

// The search box of every network at once. Created once: SmartSearch reruns its
// suggestions when `source` changes.
export const GLOBAL_SEARCH = globalSearch(NETWORKS)
