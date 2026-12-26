import type { XCommunityPosts, XPostBody, XPostPage, XPostReplies, XProfileTab, XUserPosts } from '@social-apis/x/apiTypes'
import { ApiError, apiGet } from '../../lib/api'
import { xApi } from './api'
import { postMedia, sharedBroadcast } from './broadcast'
import type { CommentPage, FeedComment, FeedEntry, FeedLoader, FeedPage, FeedSource } from '../../lib/feed'
import { t } from '../../lib/i18n'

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
// X gives the whole conversation above a post with it: one request for all of it.
const conversationAbove = (id: string) => async (signal: AbortSignal) => {
  const parent = await apiGet<XPostPage>(xApi.post(id), signal)
  return [...parent.parents.map((item) => xEntry(item)), xEntry(parent)]
}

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
    { icon: 'repost', label: t('counts.reposts'), value: post.reposts },
    { icon: 'quote', label: t('counts.quotes'), value: post.quotes },
    { icon: 'bookmark', label: t('counts.saves'), value: post.bookmarks },
  ],
  // An article it publishes is read here; a live it shares is played as a video (postMedia),
  // not shown as a link.
  link: post.article
    ? {
        url: `https://x.com/i/status/${post.id}`,
        title: t('x.articleTitle', { title: post.article.title }),
        domain: 'x.com',
        image: post.article.cover_url,
        to: `/x/status/${post.id}`,
      }
    : post.link && !post.media.length && !sharedBroadcast(post)
      ? { url: post.link.url, title: post.link.title, domain: post.link.domain, image: post.link.image_url }
      : null,
  quoted: 'quoted' in post && post.quoted ? xEntry(post.quoted as XPostBody) : null,
  replyTo: post.reply_to
    ? {
        id: post.reply_to.id,
        handle: post.reply_to.username,
        load: conversationAbove(post.reply_to.id),
      }
    : null,
  loadComments: xComments(post.id),
})

type XPage = { posts: XPostBody[]; pinned?: XPostBody | null; next_cursor?: string | null }

// Posts of an endpoint page after page (a profile's tab, its highlights, a post's replies):
// `pathFor(cursor)` is where each page is; its pinned post, if any, first. `hide`: a post's id
// whose replies these are (they don't show it above each one).
export const xPages =
  (pathFor: (cursor?: string) => string, options: { hide?: string; cursor?: string } = {}): FeedSource =>
  async (signal) => {
    const page = await apiGet<XPage>(pathFor(options.cursor), signal)
    const entryOf = (post: XPostBody) => {
      const entry = xEntry(post)
      return post.reply_to?.id === options.hide ? { ...entry, replyTo: null } : entry
    }
    return {
      extra: page.pinned ? [{ ...entryOf(page.pinned), pinned: true }] : [],
      entries: page.posts.filter((post) => post.id !== page.pinned?.id).map(entryOf),
      next: page.next_cursor ? xPages(pathFor, { ...options, cursor: page.next_cursor }) : undefined,
    }
  }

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
    return {
      entries: posts.posts.map((post) => xEntry(post, item)),
      extra: posts.pinned ? [{ ...xEntry(posts.pinned, item), pinned: true }] : [],
    }
  }
  return {
    entries: timeline.posts.map((post) => xEntry(post, item)),
    extra: [
      ...(timeline.pinned ? [{ ...xEntry(timeline.pinned, item), pinned: true }] : []),
      ...(reposts?.posts ?? []).map((post) => xEntry(post, item)),
    ],
    next: timeline.next_cursor ? timelinePosts(item, timeline.next_cursor) : undefined,
  }
}

// More of an author: with the account, all their posts page by page; without (412), the 5 X shows.
export const authorPosts =
  (username: string): FeedSource =>
  async (signal) => {
    try {
      return await xPages((cursor) => xApi.userTimeline(username, 'posts', cursor))(signal)
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 412)) throw error
    }
    return xPages(() => xApi.userPosts(username))(signal)
  }
