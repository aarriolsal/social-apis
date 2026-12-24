import type { TikTokComments, TikTokUserVideos, TikTokVideo } from '@social-apis/tiktok/api-types'
import type { GalleryItem } from '../../components/MediaGallery'
import { apiGet } from '../../lib/api'
import { tiktokApi } from './api'
import type { FeedComment, FeedEntry, FeedLoader, FeedPage } from '../../lib/feed'

// A video plays through the app (TikTok serves it only with its cookies); photo posts are photos.
const media = (video: TikTokVideo): GalleryItem[] =>
  video.kind === 'photos'
    ? video.images.map((url) => ({ type: 'image', url, thumbnail_url: null, width: null, height: null }))
    : [
        {
          type: 'video',
          url: tiktokApi.media(video.id),
          thumbnail_url: video.cover_url,
          width: video.width ?? 9,
          height: video.height ?? 16,
        },
      ]

// A TikTok video in a timeline. `fallback`: who to show when TikTok leaves out the author.
export const tiktokEntry = (video: TikTokVideo, fallback?: { key: string; image?: string | null }): FeedEntry => ({
  id: video.id,
  network: 'tiktok',
  path: `/tiktok/video/${video.id}`,
  author: {
    name: video.author?.name ?? fallback?.key ?? 'TikTok',
    handle: video.author?.username ?? fallback?.key ?? null,
    avatar: video.author?.avatar_url ?? fallback?.image ?? null,
    verified: Boolean(video.author?.is_verified),
  },
  text: video.description,
  created_at: video.created_at,
  media: media(video),
  cover: video.cover_url,
  likes: video.stats.likes,
  replies: video.stats.comments,
  views: video.stats.plays,
  extra: [
    { icon: 'share', label: 'compartidos', value: video.stats.shares },
    { icon: 'bookmark', label: 'guardados', value: video.stats.saves },
  ],
  loadComments: async (signal) =>
    (await apiGet<TikTokComments>(tiktokApi.comments(video.id), signal)).comments.map((comment): FeedComment => ({
      id: comment.id,
      author: {
        name: comment.author?.name ?? 'TikTok',
        handle: comment.author?.username ?? null,
        avatar: comment.author?.avatar_url ?? null,
        verified: false,
      },
      text: comment.text,
      created_at: comment.created_at,
      likes: comment.likes,
    })),
})

// A profile's latest videos (its first page).
// A profile's videos, page after page (older ones with the cursor).
const userVideos =
  (item: { key: string; image?: string | null }, cursor?: string) =>
  async (signal: AbortSignal): Promise<FeedPage> => {
    const page = await apiGet<TikTokUserVideos>(tiktokApi.userVideos(item.key, cursor), signal)
    return {
      entries: page.videos.map((video) => tiktokEntry(video, item)),
      next: page.next_cursor ? userVideos(item, page.next_cursor) : undefined,
    }
  }

export const tiktokFeed: FeedLoader = (item, signal) =>
  item.kind === 'profile' ? userVideos(item)(signal) : Promise.resolve({ entries: [] })
