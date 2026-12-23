import { sizeOf } from '@social-apis/core/server'
// Telegram's posts and cards in the common shape that is kept (see `store` in ./api).
import type { PostRecord, ProfileRecord } from '@social-apis/core/server'
import type { TelegramCard, TelegramPost } from './api-types'

export const telegramPost = (post: TelegramPost): PostRecord => ({
  network: 'telegram',
  // Post numbers are per channel.
  externalId: `${post.channel}/${post.id}`,
  author: { username: post.channel, name: post.author.name, avatarUrl: post.author.photo_url },
  text: post.text || post.link_preview?.title || post.document?.title || post.poll?.question || '',
  createdAt: post.created_at,
  url: post.url,
  path: `/telegram/@${post.channel}/${post.id}`,
  media: post.media.map((item) => ({ type: item.type, url: item.url, thumbnailUrl: item.thumbnail_url, ...sizeOf(item) })),
  likes: post.reactions.length ? post.reactions.reduce((total, reaction) => total + (reaction.count ?? 0), 0) : null,
  views: post.views,
  // Where it was forwarded from: a channel an index can find.
  mentions: post.forwarded_from?.username ? [post.forwarded_from.username] : [],
  links: [...post.links.map((link) => link.url), ...(post.link_preview?.url ? [post.link_preview.url] : [])],
})

export const telegramProfile = (card: TelegramCard): ProfileRecord => ({
  network: 'telegram',
  username: card.username,
  name: card.title,
  bio: card.description,
  avatarUrl: card.photo_url,
  url: card.url,
  verified: card.verified,
  followers: card.subscribers ?? card.members ?? card.monthly_users,
})
