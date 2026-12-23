import { sizeOf } from '@social-apis/core/server'
// Threads' posts and profiles in the common shape that is kept (see `store` in ./api).
import type { PostRecord, ProfileRecord } from '@social-apis/core/server'
import type { ThreadsPost, ThreadsProfile, ThreadsProfileSummary } from './api-types'

type Post = Pick<ThreadsPost, 'id' | 'code' | 'url' | 'author' | 'text' | 'created_at' | 'likes' | 'replies' | 'reposts' | 'media'>

export const threadsPost = (post: Post): PostRecord => ({
  network: 'threads',
  externalId: post.id,
  author: post.author
    ? { username: post.author.username, avatarUrl: post.author.profile_pic_url, verified: post.author.is_verified }
    : null,
  text: post.text,
  createdAt: post.created_at,
  url: post.url,
  path: `/threads/post/${post.code}`,
  media: post.media.map((item) => ({
    type: item.type,
    url: item.url,
    thumbnailUrl: 'thumbnail_url' in item ? (item.thumbnail_url as string | null) : null,
    ...sizeOf(item),
  })),
  likes: post.likes,
  replies: post.replies,
  reposts: post.reposts,
})

export const threadsProfile = (profile: ThreadsProfile): ProfileRecord => ({
  network: 'threads',
  username: profile.username,
  externalId: profile.id,
  name: profile.full_name,
  bio: profile.biography,
  avatarUrl: profile.profile_pics.at(-1)?.url ?? profile.profile_pics[0]?.url ?? null,
  url: `https://www.threads.com/@${profile.username}`,
  verified: profile.is_verified,
  followers: profile.follower_count,
})

export const threadsProfileSummary = (profile: ThreadsProfileSummary): ProfileRecord => ({
  network: 'threads',
  username: profile.username,
  externalId: profile.id,
  name: profile.full_name,
  bio: profile.biography,
  avatarUrl: profile.profile_pic_url,
  url: profile.url,
  verified: profile.is_verified,
})
