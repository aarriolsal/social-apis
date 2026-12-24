import type { XCommunityPosts, XPostBody, XPostPage, XPostReplies, XProfileTab, XUserPosts } from '@social-apis/x/api-types'
import { ApiError, apiGet } from '../../lib/api'
import { xApi } from './api'
import { postMedia, sharedBroadcast } from './broadcast'
import type { CommentPage, FeedComment, FeedEntry, FeedLoader, FeedPage } from '../../lib/feed'

const author = (post: XPostBody, fallback?: { label: string; image?: string | null }) =>
  post.author
    ? { name: post.author.name, handle: post.author.username, avatar: post.author.avatar_url, verified: post.author.is_verified }
    : { name: fallback?.label ?? 'X', handle: null, avatar: fallback?.image ?? null, verified: false }

const commentOf = (reply: XPostBody): FeedComment => ({
  id: reply.id,
  author: author(reply),
  text: reply.text,
  created_at: reply.created_at,
  likes: reply.likes,
})

// With the account, a page of all the replies (and the way to the next).
const repliesPage =
  (id: string, cursor: string | null) =>
  async (signal: AbortSignal): Promise<CommentPage> => {
    const data = await apiGet<XPostReplies>(xApi.postReplies(id, 'relevance', cursor), signal)
    return {
      comments: data.posts.map(commentOf),
      next: data.next_cursor && data.posts.length ? repliesPage(id, data.next_cursor) : undefined,
    }
  }

// A post's comments: all of them with the account; without it (412), the few X shows.
export const xComments =
  (id: string) =>
  async (signal: AbortSignal): Promise<FeedComment[] | CommentPage> => {
    try {
      return await repliesPage(id, null)(signal)
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 412)) throw error
    }
    return (await apiGet<XPostPage>(xApi.post(id), signal)).reply_list.map(commentOf)
  }

// An X post in «Siguiendo». `fallback`: who to show when X leaves out the author (the followed item).
export const xEntry = (post: XPostBody, fallback?: { label: string; image?: string | null }): FeedEntry => ({
  id: post.id,
  network: 'x',
  path: `/x/status/${post.id}`,
  author: author(post, fallback),
  text: post.text,
  created_at: post.created_at,
  media: postMedia(post),
  cover: null,
  repostedBy: 'reposted_by' in post ? (post.reposted_by as string | null) : null,
  likes: post.likes,
  replies: post.replies,
  views: post.views,
  extra: [
    { icon: 'repost', label: 'reposts', value: post.reposts },
    { icon: 'quote', label: 'citas', value: post.quotes },
    { icon: 'bookmark', label: 'guardados', value: post.bookmarks },
  ],
  // A live it shares is played as a video (postMedia), not shown as a link.
  link:
    post.link && !post.media.length && !sharedBroadcast(post)
      ? { url: post.link.url, title: post.link.title, domain: post.link.domain, image: post.link.image_url }
      : null,
  quoted: 'quoted' in post && post.quoted ? xEntry(post.quoted as XPostBody) : null,
  replyTo: post.reply_to
    ? {
        handle: post.reply_to.username,
        load: async (signal) => {
          const parent = await apiGet<XPostPage>(xApi.post(post.reply_to!.id), signal)
          return xEntry(parent)
        },
      }
    : null,
  loadComments: xComments(post.id),
})

// A profile's latest posts (the pinned one too, by its date), or a community's highlighted ones.
// A profile's posts with the X account, page after page (its whole timeline).
const timelinePosts =
  (item: { key: string; label: string; image?: string | null }, cursor: string) =>
  async (signal: AbortSignal): Promise<FeedPage> => {
    const page = await apiGet<XProfileTab>(xApi.userTimeline(item.key, 'posts', cursor), signal)
    return {
      entries: page.posts.map((post) => xEntry(post, item)),
      next: page.next_cursor ? timelinePosts(item, page.next_cursor) : undefined,
    }
  }

export const xFeed: FeedLoader = async (item, signal) => {
  if (item.kind === 'community') {
    const community = await apiGet<XCommunityPosts>(xApi.communityPosts(item.key), signal)
    return { entries: community.posts.map((post) => xEntry(post, item)) }
  }
  if (item.kind !== 'profile') return { entries: [] }
  // With the X account, its whole timeline page after page and its reposts; without one, the
  // 5 posts X shows to a visitor.
  const [timeline, reposts] = await Promise.all([
    apiGet<XProfileTab>(xApi.userTimeline(item.key, 'posts'), signal).catch(() => null),
    apiGet<XProfileTab>(xApi.userTimeline(item.key, 'reposts'), signal).catch(() => null),
  ])
  if (!timeline) {
    const posts = await apiGet<XUserPosts>(xApi.userPosts(item.key), signal)
    return { entries: posts.posts.map((post) => xEntry(post, item)), extra: posts.pinned ? [xEntry(posts.pinned, item)] : [] }
  }
  return {
    entries: timeline.posts.map((post) => xEntry(post, item)),
    extra: [...(timeline.pinned ? [timeline.pinned] : []), ...(reposts?.posts ?? [])].map((post) => xEntry(post, item)),
    next: timeline.next_cursor ? timelinePosts(item, timeline.next_cursor) : undefined,
  }
}
