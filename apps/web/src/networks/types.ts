import type { TrendPeriod } from '../lib/periods'
import type { FilterGroup } from '../components/FilterTabs'
import type { ComponentType, ReactNode } from 'react'
import type { TextLinks } from '../components/RichText'
import type { CommentLoader, FeedEntry, FeedLoader, FeedSource } from '../lib/feed'
import type { IconName } from '../components/Icons'
import type { ProfileLinkItem } from '../components/ProfileLinks'
import type { Tab } from '../lib/useTab'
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
  // What it is about, which gives its profile and post pages their shape: `media`, photos and
  // videos first (Instagram, TikTok: a grid of pictures, the post's media big); `text`, posts
  // to read (X, Threads, Telegram: a list of posts, the conversation around a post).
  type: NetworkType
  // Media networks: the shape of their grids' tiles (Instagram's, three in a row; TikTok's, tall).
  grid?: 'square' | 'portrait'
  // Its profile page (/<id>/@username) and its posts' page: what each shows, in the shape of
  // its type. Their routes are added by the app after `routes`.
  profile: NetworkProfile
  post: NetworkPost

  // Its tabs between its home (under its logo) and «Perfil», e.g. trends and lives.
  sections?: NetworkLink[]
  // Its other pages, relative to /<id> (its home, profile and post pages are added by the app).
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
  comments?: (id: string) => CommentLoader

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

export type NetworkType = 'media' | 'text'

// A count of a profile («1,2 M seguidores»); without a value it isn't shown.
export type ProfileStat = { value: number | null | undefined; label: string }
// A line about a profile: its category, place, website, when it joined…
export type ProfileFact = { text: string; icon?: IconName; href?: string; muted?: boolean }

// A profile as the profile page shows it, whatever its network.
export type ProfileView = {
  username: string
  name: string
  avatar: string | null
  verified: boolean
  // After its @name: pronouns, «Cuenta privada», the kind of verification…
  notes?: string[]
  banner?: string | null
  bio?: string | null
  facts?: ProfileFact[]
  links?: ProfileLinkItem[]
  stats: ProfileStat[]
  // Topics it is about (each opens its page).
  chips?: NetworkLink[]
  // Its page on the network («Ver en …»).
  url?: string | null
  // Where its live on air is seen, when it's live now.
  live?: string | null
  // Why its posts aren't shown (a private account, a group…), in place of its tabs.
  closed?: string | null
  // Whether it can be followed in the app (default yes).
  followable?: boolean
}

// A tab of a profile: its posts page after page (in a grid or a list, by the network's type)
// or its own view.
export type ProfileTab = {
  id: string
  label: string
  // The endpoint it shows, for its JSON links.
  path: string
  // Its posts, page after page; null while it can't know yet (e.g. if there's an account).
  load?: FeedSource | null
  // Instead, its own view (playlists, stories…).
  View?: ComponentType<{ username: string }>
  empty?: string
  // Why it can't be seen (it needs the account…): shown instead.
  unavailable?: string
  // Shown under its posts (what the network leaves out…).
  note?: string
  // In a grid, whose each post is (posts of other accounts: reposts).
  showAuthor?: boolean
  // Under its posts, those the archive kept of the profile while followed (for networks that
  // give only the latest few: they add up over time).
  kept?: boolean
  // A search among its posts (?q=), e.g. inside a Telegram channel.
  search?: { placeholder: string; load: (query: string) => FeedSource; path: (query: string) => string; empty: (query: string) => string }
}

// A network's profile page. `P`: what its endpoint answers.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type NetworkProfile<P = any> = {
  // Its endpoint by the @name in the URL.
  path: (username: string) => string
  view: (profile: P) => ProfileView
  // Its tabs (a hook: they may depend on the account, on what's followed, on stories…).
  useTabs: (profile: P) => ProfileTab[]
  // When there's no such profile.
  notFound: (username: string) => string
  // Its picture, when it does something (TikTok's opens today's stories).
  Avatar?: ComponentType<{ profile: P; size: number }>
  // At the end of its header (highlights, interests…).
  Extra?: ComponentType<{ profile: P }>
  // Between its header and its tabs (similar accounts…).
  Below?: ComponentType<{ profile: P }>
  // Other endpoints it uses, for its JSON links.
  paths?: (username: string) => string[]
}

// What a post page shows besides the post itself.
export type PostDetails = {
  place?: NetworkLink | { label: string; to?: undefined }
  audio?: { title: string; artist?: string | null }
  // Topics, #tags… (each opens its page).
  chips?: NetworkLink[]
  // People in it (coauthors, tagged), each with a link to their profile.
  people?: { label: string; people: FeedEntry['author'][] }[]
  // Short facts: its length, «Generado con IA», «Anuncio»…
  facts?: string[]
  // Files that go with it (subtitles…).
  files?: { label: string; href: string }[]
  // Its page on the network.
  url?: string | null
}

export type PostView = {
  entry: FeedEntry
  // Its key in the history (its code or id).
  key: string
  // The posts it answers, oldest first (the conversation above it).
  parents?: FeedEntry[]
  details?: PostDetails
}

// What is shown beside the post: its replies as posts (text networks' conversations) or its
// comments; with an order to choose, and a note about what the network leaves out.
export type PostReplies = {
  // A new key: a new list (another order).
  key: string
  title?: string
  load: { posts: FeedSource } | { comments: CommentLoader } | null
  sorts?: { tabs: Tab<string>[]; current: string; select: (id: string) => void }
  empty?: string
  note?: string
}

// More posts under it: of its author, or related.
export type PostMore = { title: string; load: FeedSource; path: string; empty?: string }

// A network's post page. `P`: what its endpoint answers.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type NetworkPost<P = any> = {
  // Its route, relative to /<id> (e.g. 'p/:code').
  route: string
  // Its endpoint from the route's params; null when they aren't valid (not found).
  path: (params: Record<string, string | undefined>) => string | null
  view: (post: P) => PostView
  notFound: string
  // The posts it answers when they come from another endpoint (Threads').
  loadParents?: (post: P) => (signal: AbortSignal) => Promise<FeedEntry[]>
  // Its replies or comments (a hook: an order to choose, the account…). By default, its
  // entry's `loadComments`.
  useReplies?: (post: P) => PostReplies
  // Under it: more of its author, related posts… (but this one).
  more?: (post: P) => PostMore[]
  // Below the post itself (an X article's text…).
  Extra?: ComponentType<{ post: P }>
  paths?: (params: Record<string, string | undefined>) => string[]
}

// Its profile and post pages, typed by what their endpoints answer.
export const defineProfile = <P>(profile: NetworkProfile<P>): NetworkProfile => profile
export const definePost = <P>(post: NetworkPost<P>): NetworkPost => post
