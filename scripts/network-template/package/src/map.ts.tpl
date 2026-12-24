// From what __NAME__ answers to the shape of this API (what the web reads: ./api-types).
import type { Raw__PASCAL__Post, Raw__PASCAL__User } from './types'

export const mapUser = (user: Raw__PASCAL__User) => ({
  id: user.id,
  username: user.username,
  name: user.display_name,
  bio: user.note,
  avatar_url: user.avatar,
  followers: user.followers_count,
  url: user.url,
})

export const mapPost = (post: Raw__PASCAL__Post) => ({
  id: post.id,
  url: post.url,
  created_at: post.created_at,
  text: post.content,
  author: mapUser(post.account),
  media: post.media.map((item) => ({
    type: item.type,
    url: item.url,
    thumbnail_url: item.preview_url,
    width: item.width,
    height: item.height,
  })),
  likes: post.likes,
  replies: post.replies,
})

export const mapUserPosts = (data: { user: Raw__PASCAL__User; posts: Raw__PASCAL__Post[] }) => ({
  user: mapUser(data.user),
  posts: data.posts.map(mapPost),
})

export const mapSearchUsers = (query: string, users: Raw__PASCAL__User[]) => ({ query, users: users.map(mapUser) })
