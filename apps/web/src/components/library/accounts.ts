import type { TextLinks } from '../RichText'
import type { FeedEntry } from '../../lib/feed'
import { networkById } from '../../networks/registry'

// Where @mentions, #tags and links in a post's text go: its network says. Every entry comes
// from a registered network; were one not, its text would show without links.
const NO_LINKS: TextLinks = { mention: () => '', tag: () => '', url: () => null }
export const textLinksOf = (network: string): TextLinks => networkById(network)?.textLinks ?? NO_LINKS

// Where an account of that network opens (its profile, as @mentions do).
export const profilePath = (network: string, handle: string | null) => (handle ? textLinksOf(network).mention(handle) : null)

export type ShownAccount = FeedEntry['author'] & { network: string; path: string | null; posts: number }

// The accounts behind some posts, in the order they first appear: loading more posts only
// adds accounts at the end (behind «Mostrar más»), the ones already shown stay put.
export const accountsOf = (entries: FeedEntry[]): ShownAccount[] => {
  const byKey = new Map<string, ShownAccount>()
  for (const entry of entries) {
    const key = `${entry.network}:${entry.author.handle ?? entry.author.name}`
    const known = byKey.get(key)
    if (known) known.posts += 1
    else byKey.set(key, { ...entry.author, network: entry.network, path: profilePath(entry.network, entry.author.handle), posts: 1 })
  }
  return [...byKey.values()]
}
