import type { XBroadcast, XPostBody, XSubtitles } from '@social-apis/x/api-types'
import type { GalleryItem } from '../../components/MediaGallery'
import { apiGet } from '../../lib/api'
import { languageName, type SubtitleTrack } from '../../lib/media'
import { xApi } from './api'
import { resolveXLink } from './links'
import { t } from '../../lib/i18n'

// The id of the live a post shares (its link card points to x.com/i/broadcasts/<id>), or null.
export const sharedBroadcast = (post: Pick<XPostBody, 'link'>): string | null => {
  const path = post.link ? resolveXLink(post.link.url) : null
  return path?.startsWith('/x/broadcasts/') ? path.slice('/x/broadcasts/'.length) : null
}

// A video's subtitles (often made by X): X only says which there are from its playlist, so they
// are asked for when it's played.
const subtitlesOf = (id: string, index: number) => async (): Promise<SubtitleTrack[]> => {
  const found = await apiGet<XSubtitles>(xApi.subtitles(id, index))
  return found.subtitles.map((track) => ({
    src: xApi.subtitleFile(id, index, track.language),
    language: track.language,
    label: `${languageName(track.language)}${track.auto ? t('x.automatic') : ''}`,
  }))
}

// A post's photos and videos, with the live it shares as one more video: played right there,
// asking X for the stream only when it's played.
export const postMedia = (post: Pick<XPostBody, 'id' | 'media' | 'link'>): GalleryItem[] => {
  const media = post.media.map((item, index) =>
    item.type === 'video' && !item.is_gif ? { ...item, subtitles: subtitlesOf(post.id, index) } : item,
  )
  const id = sharedBroadcast(post)
  if (!id || !post.link) return media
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
  return [...media, live]
}
