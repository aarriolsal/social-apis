import { resolveXLink } from './links'
import type { TextLinks } from '../../components/RichText'
import { language } from '../../lib/i18n'

export const NETWORK = 'x'

// @mentions open the profile; #tags, which X only shows logged in, search every network.
export const X_LINKS: TextLinks = {
  mention: (username) => `/x/@${username}`,
  tag: (tag) => `/search?q=${encodeURIComponent(`#${tag}`)}`,
  // Posts, lives, Spaces and profiles of x.com open here.
  url: resolveXLink,
}

const monthYear = new Intl.DateTimeFormat(language(), { month: 'long', year: 'numeric' })
export const formatJoined = (iso: string) => monthYear.format(new Date(iso))
