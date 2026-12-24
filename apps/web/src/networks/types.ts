import type { TrendPeriod } from '../lib/periods'
import type { FilterGroup } from '../components/FilterTabs'
import type { ComponentType, ReactNode } from 'react'
import type { TextLinks } from '../components/RichText'
import type { CommentPage, FeedComment, FeedEntry, FeedLoader } from '../lib/feed'
import type { SearchAdapter } from '../lib/search'
import type { Source } from '../lib/sources'

// A link to a page of the app, with its text.
export type NetworkLink = { to: string; label: string }

// A profile found by a search, in any network.
export type FoundProfile = {
  username: string
  name: string | null
  bio: string | null
  verified: boolean
  avatar: string | null
}

// Which posts the general search shows (its tabs): the most relevant, the latest, or
// those with photos or videos. A network without its own search for one gives what it
// has: the page sorts them by date (latest) or keeps those with media (media).
export type PostsKind = 'top' | 'latest' | 'media'

// What a network's search results may depend on.
export type SearchContext = {
  // Whether an account of the network is connected in «Cuentas»; null while loading.
  account: boolean | null
  kind: PostsKind
}

// Everything the app needs to know about a network. Each one lives in
// src/networks/<id>/ and exports its definition from index.tsx; src/networks/index.ts
// lists them. The app (menu, router, home page, search, «Siguiendo», trends, lives,
// accounts…) is built from these definitions: adding a network is writing its folder
// and adding it to that list. See docs/ADDING_A_NETWORK.md.
export type NetworkDefinition = {
  // Its pages are under /<id>, its endpoints under /api/<id>, and its icon is
  // public/networks/<id>.png.
  id: string
  name: string
  // Accent colour for its menu entry, tabs and cards.
  color: string
  // What can be seen of it, in one line (its card on the home page).
  tagline: string

  // Its tabs between its home (under its logo) and «Perfil», e.g. trends and lives.
  sections?: NetworkLink[]
  // Its pages, relative to /<id> (its home is added by the app).
  // Its profile page usually goes last, as ':handle' (/<id>/@username).
  routes: { path: string; element: ReactNode }[]
  // Shortcuts on its home while nothing of it is followed.
  examples: NetworkLink[]

  // Its search box: suggestions while typing, and where Enter or a pasted link goes.
  search: SearchAdapter
  // Where @mentions, #tags and links in its posts' text open.
  textLinks: TextLinks
  // What a followed profile, tag… has published lately, for «Siguiendo».
  feed: FeedLoader
  // The comments of one of its posts by its id (for those kept in the archive).
  comments?: (id: string) => (signal: AbortSignal) => Promise<FeedComment[] | CommentPage>

  // Its results in the general search (/search?q=), as two columns: profiles and posts.
  // «Todas» mixes these of every network.
  find: {
    profiles: (query: string, context: SearchContext) => Source<FoundProfile[]>
    posts: (query: string, context: SearchContext) => Source<FeedEntry[]>
    // Title of the posts column in its own tab: «Hilos», «Vídeos»…
    postsLabel: string
    // Networks whose accounts are one person's under the same @name (Threads and
    // Instagram): «Todas» shows them in one row.
    accountGroup?: string
  }

  // What was trending in a period (today, this week, this month), in the home page's
  // «Tendencias» (mixed with other networks'). A network whose API only says «now» can
  // answer from the archive (what it kept of the period, most viewed first).
  trends?: (period: TrendPeriod) => Source<FeedEntry[]>
  // Its filters in «Tendencias» (in its dialog): groups of options (a hook: some may load,
  // or need its account), and what the chosen ones show instead of `trends`.
  trendFilters?: {
    // What it shows with nothing chosen (e.g. «Global Trending: lo más popular hoy»).
    unfiltered: string
    // `chosen`: what is chosen now (some groups' options depend on it, e.g. a country's topics).
    useGroups: (chosen: Record<string, string[]>) => TrendFilterGroup[]
    // `chosen`: the values chosen in each group, by its id. Null: nothing chosen, `trends`.
    // Sources with `next` go on page after page.
    sources: (chosen: Record<string, string[]>, period: TrendPeriod) => Source<FeedEntry[]>[] | null
  }
  // What the network itself shows to discover (e.g. TikTok's videos one after another): below
  // its home, under what you follow there, with `hint` (the invitation to scroll down), and
  // alone in the home page's «Explorar».
  homeFeed?: ComponentType<{ hint?: boolean }>
  // What it gives to discover as a list of posts (page after page), mixed with the other
  // networks' in the home page's «Explorar». A hook: called on every render, always.
  useExplore?: () => Source<FeedEntry[]>
  // Lives on air, in the home page's «Directos».
  live?: { Rooms: ComponentType; path: string }
  // Its account in «Cuentas»: what connecting it adds, and its official login page (its name
  // links there: the session is started in the network's own web). Without it, no card.
  account?: { unlocks: string; login: string }
}

// A group of options of a network's trend filters: a category, the topics trending now…
export type TrendFilterGroup = FilterGroup
