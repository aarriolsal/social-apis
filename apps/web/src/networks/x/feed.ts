import type { XCommunityPosts, XPost, XPostPage, XUserPosts } from '@social-apis/x/api-types'
import { apiGet } from '../../lib/api'
import { xApi } from './api'
import { postMedia } from './broadcast'
import type { FeedComment, FeedEntry, FeedLoader } from '../../lib/feed'

const author = (post: XPost, fallback?: { label: string; image?: string | null }) =>
  post.author
    ? { name: post.author.name, handle: post.author.username, avatar: post.author.avatar_url, verified: post.author.is_verified }
    : { name: fallback?.label ?? 'X', handle: null, avatar: fallback?.image ?? null, verified: false }

// An X post in «Para ti». `fallback`: who to show when X leaves out the author (the followed item).
export const xEntry = (post: XPost, fallback?: { label: string; image?: string | null }): FeedEntry => ({
  id: post.id,
  network: 'x',
  path: `/x/status/${post.id}`,
  author: author(post, fallback),
  text: post.text,
  created_at: post.created_at,
  media: postMedia(post),
  cover: null,
  likes: post.likes,
  replies: post.replies,
  views: post.views,
  extra: [
    { icon: 'repost', label: 'reposts', value: post.reposts },
    { icon: 'quote', label: 'citas', value: post.quotes },
    { icon: 'bookmark', label: 'guardados', value: post.bookmarks },
  ],
  // X shows some replies to someone without a session: those are its comments here.
  loadComments: async (signal) => {
    const detail = await apiGet<XPostPage>(xApi.post(post.id), signal)
    return detail.reply_list.map((reply): FeedComment => ({
      id: reply.id,
      author: author(reply),
      text: reply.text,
      created_at: reply.created_at,
      likes: reply.likes,
    }))
  },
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
