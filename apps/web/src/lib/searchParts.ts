import type { ComponentType } from 'react'

type Part = ComponentType<{ query: string; full?: boolean }>

// A network in the general search: its profiles and its posts for the query, as two
// separate blocks (columns in the network's tab, tabs across all networks). `full`: the
// network's own tab, with everything; without it, a short preview.
export type SearchParts = { Profiles: Part; Posts: Part; postsLabel: string }
