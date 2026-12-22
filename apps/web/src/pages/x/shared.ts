import { resolveXLink } from '../../lib/format'
import type { TextLinks } from '../../components/RichText'

export const NETWORK = 'x'

// @mentions open the profile; #tags, which X only shows logged in, search every network.
export const X_LINKS: TextLinks = {
  mention: (username) => `/x/@${username}`,
  tag: (tag) => `/search?q=${encodeURIComponent(`#${tag}`)}`,
  // Posts, lives, Spaces and profiles of x.com open here.
  url: resolveXLink,
}

const monthYear = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' })
export const formatJoined = (iso: string) => monthYear.format(new Date(iso))
