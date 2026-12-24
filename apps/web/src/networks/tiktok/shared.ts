import type { TextLinks } from '../../components/RichText'

export const NETWORK = 'tiktok'

// @mentions open the profile; #tags search TikTok.
export const TIKTOK_LINKS: TextLinks = {
  mention: (username) => `/tiktok/@${username}`,
  tag: (tag) => `/tiktok/search?q=${encodeURIComponent(`#${tag}`)}`,
}
