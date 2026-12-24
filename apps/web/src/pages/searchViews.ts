import type { Tab } from '../lib/useTab'
import type { SearchView } from './SearchResults'

// The tabs of every search page (the general one and each network's).
export const SEARCH_VIEWS: Tab<SearchView>[] = [
  { id: 'top', label: 'Destacados' },
  { id: 'latest', label: 'Recientes' },
  { id: 'people', label: 'Perfiles' },
  { id: 'media', label: 'Multimedia' },
]
