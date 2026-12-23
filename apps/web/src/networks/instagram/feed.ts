import type {
  InstagramLocation,
  InstagramMediaSummary,
  InstagramPopular,
  InstagramPost,
  InstagramProfile,
} from '@social-apis/instagram/api-types'
import { apiGet } from '../../lib/api'
import { instagramApi } from './api'
import type { FeedComment, FeedEntry, FeedLoader } from '../../lib/feed'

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

const detail = (code: string, signal: AbortSignal) => apiGet<InstagramPost>(instagramApi.post(code), signal)

export const instagramEntry = (post: InstagramMediaSummary, fallbackAuthor?: InstagramProfile): FeedEntry => ({
  id: post.id,
  network: 'instagram',
  path: `/instagram/p/${post.code}`,
  // The followed profile fills in what its own posts leave out; a collab's author is
  // someone else (their name and picture, not the profile's).
  author:
    post.author && post.author.username !== fallbackAuthor?.username
      ? {
          name: post.author.full_name || post.author.username,
          handle: post.author.username,
          avatar: post.author.profile_pic_url ?? null,
          verified: Boolean(post.author.is_verified),
        }
      : {
          name: post.author?.full_name || fallbackAuthor?.full_name || post.author?.username || fallbackAuthor?.username || 'Instagram',
          handle: post.author?.username ?? fallbackAuthor?.username ?? null,
          avatar: post.author?.profile_pic_url ?? fallbackAuthor?.profile_pic_url ?? null,
          verified: Boolean(post.author?.is_verified || fallbackAuthor?.is_verified),
        },
  text: post.caption ?? '',
  created_at: post.created_at ?? dateFromId(post.id),
  media: post.media,
  // Profile grids bring only the cover, without counts: the post itself has them (and the
  // same request then serves its comments, from the API's cache).
  loadDetail:
    post.media.length && post.likes != null && post.comments != null
      ? undefined
      : async (signal) => {
          const full = await detail(post.code, signal)
          return {
            media: full.media,
            likes: full.likes,
            replies: full.comments,
            views: full.plays,
            created_at: full.created_at ?? undefined,
          }
        },
  cover: post.thumbnail_url,
  likes: post.likes,
  replies: post.comments,
  views: post.plays,
  loadComments: async (signal) =>
    (await detail(post.code, signal)).comment_list
      .filter((comment) => comment.text)
      .map((comment): FeedComment => ({
        id: comment.id,
        author: {
          name: comment.author?.full_name || comment.author?.username || 'Instagram',
          handle: comment.author?.username ?? null,
          avatar: comment.author?.profile_pic_url ?? null,
          verified: Boolean(comment.author?.is_verified),
        },
        text: comment.text,
        created_at: comment.created_at,
        likes: comment.likes,
      })),
})

// A profile's latest posts, a topic's most viewed reels or a place's latest posts.
export const instagramFeed: FeedLoader = async (item, signal) => {
  if (item.kind === 'tag') {
    const popular = await apiGet<InstagramPopular>(instagramApi.popular(item.key), signal)
    return popular.reels.map((reel) => instagramEntry(reel))
  }
  if (item.kind === 'place') {
    const place = await apiGet<InstagramLocation>(instagramApi.location(item.key), signal)
    return place.posts.map((post) => instagramEntry(post))
  }
  if (item.kind !== 'profile') return []
  const profile = await apiGet<InstagramProfile>(instagramApi.user(item.key), signal)
  return profile.posts.map((post) => instagramEntry(post, profile))
}
