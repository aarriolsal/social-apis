import type { ThreadsPost, ThreadsPostReplies, ThreadsTag, ThreadsUserThreads } from '@social-apis/threads/api-types'
import { apiGet } from '../../lib/api'
import { threadsApi } from './api'
import type { FeedComment, FeedEntry, FeedLoader } from '../../lib/feed'

const author = (post: ThreadsPost) => ({
  name: post.author.username,
  handle: post.author.username,
  avatar: post.author.profile_pic_url,
  verified: post.author.is_verified,
})

// A Threads post in «Siguiendo»: its replies are its comments.
export const threadsEntry = (post: ThreadsPost): FeedEntry => ({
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
    { icon: 'repost', label: 'reposts', value: post.reposts },
    { icon: 'quote', label: 'citas', value: post.quotes },
    { icon: 'share', label: 'compartidos', value: post.shares },
  ],
  loadComments: async (signal) => {
    const replies = await apiGet<ThreadsPostReplies>(threadsApi.postReplies(post.code), signal)
    return replies.replies.map((reply): FeedComment => ({
      id: reply.id,
      author: author(reply),
      text: reply.text,
      created_at: reply.created_at,
      likes: reply.likes,
    }))
  },
})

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
