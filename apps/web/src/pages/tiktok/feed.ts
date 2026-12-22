import type { TikTokUserVideos } from '@social-apis/tiktok/api-types'
import { apiGet, tiktokApi } from '../../lib/api'
import type { FeedEntry, FeedLoader } from '../../lib/feed'

// A profile's latest videos (its first page: TikTok reads it with Chrome and paces it).
export const tiktokFeed: FeedLoader = async (item, signal) => {
  if (item.kind !== 'profile') return []
  const page = await apiGet<TikTokUserVideos>(tiktokApi.userVideos(item.key), signal)
  return page.videos.map(
    (video): FeedEntry => ({
      id: video.id,
      network: 'tiktok',
      path: `/tiktok/video/${video.id}`,
      author: {
        name: video.author?.name ?? item.key,
        handle: video.author?.username ?? item.key,
        avatar: video.author?.avatar_url ?? item.image ?? null,
        verified: Boolean(video.author?.is_verified),
      },
      text: video.description,
      created_at: video.created_at,
      image: video.cover_url,
      video: video.kind === 'video',
      likes: video.stats.likes,
      replies: video.stats.comments,
    }),
  )
}
