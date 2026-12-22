import type { InstagramLocation, InstagramMediaSummary, InstagramPopular, InstagramProfile } from '@social-apis/instagram/api-types'
import { apiGet, instagramApi } from '../../lib/api'
import type { FeedEntry, FeedLoader } from '../../lib/feed'

// Instagram ids carry their creation time (ms since its 2011-08-24 epoch, shifted 23 bits),
// which profile grids leave out.
const IG_EPOCH_MS = 1314220021721
const dateFromId = (id: string) => {
  try {
    const ms = Number(BigInt(id) >> 23n) + IG_EPOCH_MS
    return ms > IG_EPOCH_MS && ms < Date.now() + 86_400_000 ? new Date(ms).toISOString() : null
  } catch {
    return null
  }
}

const entry = (post: InstagramMediaSummary, fallbackAuthor?: InstagramProfile): FeedEntry => ({
  id: post.id,
  network: 'instagram',
  path: `/instagram/p/${post.code}`,
  author: {
    name: post.author?.full_name || fallbackAuthor?.full_name || post.author?.username || fallbackAuthor?.username || 'Instagram',
    handle: post.author?.username ?? fallbackAuthor?.username ?? null,
    avatar: post.author?.profile_pic_url ?? fallbackAuthor?.profile_pic_url ?? null,
    verified: Boolean(post.author?.is_verified || fallbackAuthor?.is_verified),
  },
  text: post.caption ?? '',
  created_at: post.created_at ?? dateFromId(post.id),
  image: post.thumbnail_url,
  video: post.kind === 'video' || post.is_reel,
  likes: post.likes,
  replies: post.comments,
})

// A profile's latest posts, a topic's most viewed reels or a place's latest posts.
export const instagramFeed: FeedLoader = async (item, signal) => {
  if (item.kind === 'tag') {
    const popular = await apiGet<InstagramPopular>(instagramApi.popular(item.key), signal)
    return popular.reels.map((reel) => entry(reel))
  }
  if (item.kind === 'place') {
    const place = await apiGet<InstagramLocation>(instagramApi.location(item.key), signal)
    return place.posts.map((post) => entry(post))
  }
  if (item.kind !== 'profile') return []
  const profile = await apiGet<InstagramProfile>(instagramApi.user(item.key), signal)
  return profile.posts.map((post) => entry(post, profile))
}
