import type { ThreadsPost, ThreadsProfile, ThreadsTag, ThreadsUserThreads } from '@social-apis/threads/api-types'
import { apiGet, threadsApi } from '../../lib/api'
import type { FeedEntry, FeedLoader } from '../../lib/feed'

const entry = (post: ThreadsPost): FeedEntry => ({
  id: post.id,
  network: 'threads',
  path: `/threads/post/${post.code}`,
  author: { name: post.author.username, handle: post.author.username, avatar: post.author.profile_pic_url, verified: post.author.is_verified },
  text: post.text,
  created_at: post.created_at,
  image: post.media[0]?.thumbnail_url ?? (post.media[0]?.type === 'image' ? post.media[0].url : null),
  video: post.media.some((media) => media.type === 'video'),
  likes: post.likes,
  replies: post.replies,
})

// A profile's latest threads, or a tag's highlighted ones.
export const threadsFeed: FeedLoader = async (item, signal) => {
  if (item.kind === 'tag') {
    const tag = await apiGet<ThreadsTag>(threadsApi.tag(item.key), signal)
    return tag.threads.map(entry)
  }
  if (item.kind !== 'profile') return []
  const profile = await apiGet<ThreadsProfile>(threadsApi.userByName(item.key), signal)
  const threads = await apiGet<ThreadsUserThreads>(threadsApi.userThreads(profile.id), signal)
  return threads.threads.map(entry)
}
