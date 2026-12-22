import type { XCommunityPosts, XPost, XUserPosts } from '@social-apis/x/api-types'
import { apiGet, xApi } from '../../lib/api'
import type { FeedEntry, FeedLoader } from '../../lib/feed'

// `fallback`: who to show when X leaves out the author (the followed item).
export const xEntry = (post: XPost, fallback?: { label: string; image?: string | null }): FeedEntry => ({
  id: post.id,
  network: 'x',
  path: `/x/status/${post.id}`,
  author: post.author
    ? { name: post.author.name, handle: post.author.username, avatar: post.author.avatar_url, verified: post.author.is_verified }
    : { name: fallback?.label ?? 'X', handle: null, avatar: fallback?.image ?? null, verified: false },
  text: post.text,
  created_at: post.created_at,
  image: post.media[0]?.thumbnail_url ?? (post.media[0]?.type === 'image' ? post.media[0].url : null),
  video: post.media.some((media) => media.type === 'video'),
  likes: post.likes,
  replies: post.replies,
})

// A profile's latest posts (the pinned one too, by its date), or a community's highlighted ones.
export const xFeed: FeedLoader = async (item, signal) => {
  if (item.kind === 'community') {
    const community = await apiGet<XCommunityPosts>(xApi.communityPosts(item.key), signal)
    return community.posts.map((post) => xEntry(post, item))
  }
  if (item.kind !== 'profile') return []
  const posts = await apiGet<XUserPosts>(xApi.userPosts(item.key), signal)
  return [...(posts.pinned ? [posts.pinned] : []), ...posts.posts].map((post) => xEntry(post, item))
}
