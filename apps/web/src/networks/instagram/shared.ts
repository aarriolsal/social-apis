import type { InstagramMediaSummary } from '@social-apis/instagram/api-types'
import type { TextLinks } from '../../components/RichText'
import type { GridItem } from './MediaGrid'
import { popularSlug } from './links'

export const NETWORK = 'instagram'

// @mentions open the profile; #tags their /popular/ page (tag pages need login).
export const INSTAGRAM_LINKS: TextLinks = {
  mention: (username) => `/instagram/@${username}`,
  tag: (tag) => `/instagram/popular/${encodeURIComponent(popularSlug(tag))}`,
}

export const toGridItem = (media: InstagramMediaSummary): GridItem => ({
  id: media.id,
  path: `/instagram/p/${media.code}`,
  thumbnail_url: media.thumbnail_url,
  caption: media.caption,
  kind: media.kind,
  plays: media.plays,
  likes: media.likes,
})
