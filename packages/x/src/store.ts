import { sizeOf } from '@social-apis/core/server'
// X's posts and profiles in the common shape that is kept (see `store` in ./api).
import type { PostRecord, ProfileRecord } from '@social-apis/core/server'
import type { XPostBody, XProfile } from './api-types'

type Post = Pick<XPostBody, 'id' | 'url' | 'author' | 'text' | 'created_at' | 'likes' | 'replies' | 'reposts' | 'views' | 'media'>

export const xPost = (post: Post): PostRecord => ({
  network: 'x',
  externalId: post.id,
  author: post.author
    ? { username: post.author.username, name: post.author.name, avatarUrl: post.author.avatar_url, verified: post.author.is_verified }
    : null,
  text: post.text,
  createdAt: post.created_at,
  url: post.url,
  path: `/x/status/${post.id}`,
  media: post.media.map((item) => ({ type: item.type, url: item.url, thumbnailUrl: item.thumbnail_url, ...sizeOf(item) })),
  likes: post.likes,
  replies: post.replies,
  reposts: post.reposts,
  views: post.views,
})

// Search results leave out the link and some figures.
type Profile = Pick<XProfile, 'id' | 'username' | 'name' | 'bio' | 'avatar_url' | 'is_verified' | 'followers'> &
  Partial<Pick<XProfile, 'url' | 'following' | 'posts_count'>>

export const xProfile = (profile: Profile): ProfileRecord => ({
  network: 'x',
  username: profile.username,
  externalId: profile.id,
  name: profile.name,
  bio: profile.bio,
  avatarUrl: profile.avatar_url,
  url: profile.url,
  verified: profile.is_verified,
  followers: profile.followers,
  following: profile.following,
  postsCount: profile.posts_count,
})
