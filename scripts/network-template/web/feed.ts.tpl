import type { __PASCAL__Post, __PASCAL__UserPosts } from '@social-apis/__ID__/api-types'
import { apiGet } from '../../lib/api'
import type { FeedEntry, FeedLoader } from '../../lib/feed'
import { __CAMEL__Api } from './api'

// One of its posts in the common shape: «Siguiendo», the general search, the Archive…
export const __CAMEL__Entry = (post: __PASCAL__Post): FeedEntry => ({
  id: post.id,
  network: '__ID__',
  path: `/__ID__/post/${post.id}`,
  author: { name: post.author.name ?? post.author.username, handle: post.author.username, avatar: post.author.avatar_url, verified: false },
  text: post.text,
  created_at: post.created_at,
  media: post.media.map((item) => ({ type: item.type, url: item.url, thumbnail_url: item.thumbnail_url, width: item.width, height: item.height })),
  cover: null,
  likes: post.likes,
  replies: post.replies,
  views: null,
})

// What a followed profile published lately.
export const __CAMEL__Feed: FeedLoader = async (item, signal) =>
  item.kind === 'profile'
    ? { entries: (await apiGet<__PASCAL__UserPosts>(__CAMEL__Api.posts(item.key), signal)).posts.map(__CAMEL__Entry) }
    : { entries: [] }
