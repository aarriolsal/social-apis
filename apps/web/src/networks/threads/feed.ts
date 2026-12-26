import type { ThreadsPost, ThreadsPostParents, ThreadsPostReplies, ThreadsTag, ThreadsUserThreads } from '@social-apis/threads/apiTypes'
import { apiGet } from '../../lib/api'
import { threadsApi } from './api'
import type { FeedComment, FeedEntry, FeedLoader, FeedSource } from '../../lib/feed'
import { t } from '../../lib/i18n'

const author = (post: ThreadsPost) => ({
  name: post.author.username,
  handle: post.author.username,
  avatar: post.author.profile_pic_url,
  verified: post.author.is_verified,
})

const replyOf = (reply: ThreadsPost): FeedComment => ({
  id: reply.id,
  author: author(reply),
  text: reply.text,
  created_at: reply.created_at,
  likes: reply.likes,
  replies: reply.replies,
})

// A Threads post, wherever it's shown: its replies are its comments. In a profile's lists it
// may bring the post it answers and the rest of its author's thread under it.
// What a post answers, and above it the rest of the conversation (if Threads gives it).
const conversationAbove = (answered: ThreadsPost) => async (signal: AbortSignal) => {
  const parent = threadsEntry(answered)
  const above = await apiGet<ThreadsPostParents>(threadsApi.postParents(answered.code), signal).catch(() => null)
  return [...(above?.parents.map((item) => threadsEntry(item)) ?? []), parent]
}

export const threadsEntry = (post: ThreadsPost & { in_reply_to?: ThreadsPost | null; continuation?: ThreadsPost[] }): FeedEntry => ({
  id: post.id,
  network: 'threads',
  path: `/threads/post/${post.code}`,
  author: author(post),
  text: post.text,
  created_at: post.created_at,
  media: post.media,
  cover: null,
  likes: post.likes,
  replies: post.replies,
  views: null,
  extra: [
    { icon: 'repost', label: t('counts.reposts'), value: post.reposts },
    { icon: 'quote', label: t('counts.quotes'), value: post.quotes },
    { icon: 'share', label: t('counts.shares'), value: post.shares },
  ],
  link: post.link && !post.media.length ? { url: post.link.url, title: post.link.title, domain: null, image: post.link.image_url } : null,
  // What it answers, and above it the rest of the conversation up to the post that started it.
  replyTo: post.in_reply_to
    ? {
        id: post.in_reply_to.id,
        handle: post.in_reply_to.author.username,
        load: conversationAbove(post.in_reply_to),
      }
    : null,
  // The chain under it: each one answers the one before.
  thread: post.continuation?.map((part, index, parts) => {
    const before = index ? parts[index - 1] : post
    return {
      ...threadsEntry(part),
      replyTo: { id: before.id, handle: before.author.username, load: async () => threadsEntry(before) },
    }
  }),
  loadComments: async (signal) => (await apiGet<ThreadsPostReplies>(threadsApi.postReplies(post.code), signal)).replies.map(replyOf),
})

// Posts of an endpoint that gives them all at once (Threads doesn't page them logged out).
export const threadsPosts =
  <T>(path: string, entriesOf: (data: T) => FeedEntry[]): FeedSource =>
  async (signal) => ({ entries: entriesOf(await apiGet<T>(path, signal)) })

// A profile's latest threads, or a tag's highlighted ones.
export const threadsFeed: FeedLoader = async (item, signal) => {
  if (item.kind === 'tag') {
    const tag = await apiGet<ThreadsTag>(threadsApi.tag(item.key), signal)
    return { entries: tag.threads.map(threadsEntry) }
  }
  if (item.kind !== 'profile') return { entries: [] }
  // Threads gives a profile's latest threads only (no further pages logged out).
  const threads = await apiGet<ThreadsUserThreads>(threadsApi.userThreads(item.key), signal)
  return { entries: threads.threads.map(threadsEntry) }
}
