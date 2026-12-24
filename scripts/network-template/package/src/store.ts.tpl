// __NAME__'s posts and profiles in the common shape that is kept (see `store` in ./api).
import { sizeOf, type PostRecord, type ProfileRecord } from '@social-apis/core/server'
import type { __PASCAL__Post, __PASCAL__User } from './api-types'

export const __CAMEL__Profile = (user: __PASCAL__User): ProfileRecord => ({
  network: '__ID__',
  username: user.username,
  externalId: user.id,
  name: user.name,
  bio: user.bio,
  avatarUrl: user.avatar_url,
  url: user.url,
  followers: user.followers,
})

export const __CAMEL__Post = (post: __PASCAL__Post): PostRecord => ({
  network: '__ID__',
  externalId: post.id,
  author: { username: post.author.username, name: post.author.name, avatarUrl: post.author.avatar_url },
  text: post.text,
  createdAt: post.created_at,
  url: post.url,
  path: `/__ID__/post/${post.id}`,
  media: post.media.map((item) => ({ type: item.type, url: item.url, thumbnailUrl: item.thumbnail_url, ...sizeOf(item) })),
  likes: post.likes,
  replies: post.replies,
})
