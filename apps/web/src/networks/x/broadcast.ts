import type { XBroadcast, XPostBody } from '@social-apis/x/api-types'
import type { GalleryItem } from '../../components/MediaGallery'
import { apiGet } from '../../lib/api'
import { xApi } from './api'
import { resolveXLink } from './links'

// The id of the live a post shares (its link card points to x.com/i/broadcasts/<id>), or null.
export const sharedBroadcast = (post: Pick<XPostBody, 'link'>): string | null => {
  const path = post.link ? resolveXLink(post.link.url) : null
  return path?.startsWith('/x/broadcasts/') ? path.slice('/x/broadcasts/'.length) : null
}

// A post's photos and videos, with the live it shares as one more video: played right there,
// asking X for the stream only when it's played.
export const postMedia = (post: Pick<XPostBody, 'media' | 'link'>): GalleryItem[] => {
  const id = sharedBroadcast(post)
  if (!id || !post.link) return post.media
  const live: GalleryItem = {
    type: 'video',
    url: null,
    thumbnail_url: post.link.image_url,
    width: 16,
    height: 9,
    link: post.link.url,
    load: async () => {
      const broadcast = await apiGet<XBroadcast>(xApi.broadcast(id))
      return broadcast.stream_url && (broadcast.is_live || broadcast.has_replay) ? broadcast.stream_url : null
    },
  }
  return [...post.media, live]
}
