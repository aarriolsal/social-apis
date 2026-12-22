import type { XCommunityPosts, XPost, XUserPosts } from '@social-apis/x/api-types'
import { apiGet, xApi } from '../../lib/api'
import type { FeedEntry, FeedLoader } from '../../lib/feed'
import type { NetworkLibraryItem } from '../../lib/library'

const entry = (post: XPost, item: NetworkLibraryItem): FeedEntry => ({
  id: post.id,
  network: 'x',
  path: `/x/status/${post.id}`,
  author: post.author
    ? { name: post.author.name, handle: post.author.username, avatar: post.author.avatar_url, verified: post.author.is_verified }
    : { name: item.label, handle: null, avatar: item.image ?? null, verified: false },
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
    return community.posts.map((post) => entry(post, item))
  }
  if (item.kind !== 'profile') return []
  const posts = await apiGet<XUserPosts>(xApi.userPosts(item.key), signal)
  return [...(posts.pinned ? [posts.pinned] : []), ...posts.posts].map((post) => entry(post, item))
}
