import type { TextLinks } from '../../components/RichText'
import { popularSlug } from './links'

export const NETWORK = 'instagram'

// @mentions open the profile; #tags their /popular/ page (tag pages need login).
export const INSTAGRAM_LINKS: TextLinks = {
  mention: (username) => `/instagram/@${username}`,
  tag: (tag) => `/instagram/popular/${encodeURIComponent(popularSlug(tag))}`,
}
