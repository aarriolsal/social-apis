import type { TelegramComments, TelegramPost, TelegramPosts } from '@social-apis/telegram/api-types'
import type { GalleryItem } from '../../components/MediaGallery'
import { apiGet } from '../../lib/api'
import type { FeedComment, FeedEntry, FeedLoader, FeedPage } from '../../lib/feed'
import { telegramApi } from './api'

// Photos and videos of a post (videos Telegram only plays in its app show their cover).
export const telegramMedia = (post: TelegramPost): GalleryItem[] =>
  post.media.map((item) => ({
    type: item.type === 'photo' || !item.url ? 'photo' : 'video',
    url: item.type === 'photo' ? item.url : (item.url ?? item.thumbnail_url),
    thumbnail_url: item.thumbnail_url,
    width: item.width,
    height: item.height,
  }))

const sum = (values: (number | null)[]) => values.reduce<number>((total, value) => total + (value ?? 0), 0)

// What a post says, also when it is only a link card or a file.
const postText = (post: TelegramPost) =>
  post.text ||
  post.link_preview?.title ||
  post.document?.title ||
  post.poll?.question ||
  (post.incomplete ? 'Solo se ve en la app de Telegram.' : '')

// A channel's post in «Siguiendo», the general search…
export const telegramEntry = (post: TelegramPost): FeedEntry => ({
  id: String(post.id),
  network: 'telegram',
  path: `/telegram/@${post.channel}/${post.id}`,
  author: { name: post.author.name, handle: post.channel, avatar: post.author.photo_url, verified: false },
  text: postText(post),
  created_at: post.created_at,
  media: telegramMedia(post),
  cover: post.link_preview?.image_url ?? null,
  // Reactions are Telegram's likes.
  likes: post.reactions.length ? sum(post.reactions.map((reaction) => reaction.count)) : null,
  replies: null,
  views: post.views,
  loadComments: async (signal) => {
    const data = await apiGet<TelegramComments>(telegramApi.comments(post.channel, post.id), signal)
    return data.comments.map((comment): FeedComment => ({
      id: String(comment.id),
      author: { name: comment.author.name, handle: null, avatar: comment.author.photo_url, verified: false },
      text: comment.text,
      created_at: comment.created_at,
      likes: comment.reactions.length ? sum(comment.reactions.map((reaction) => reaction.count)) : null,
    }))
  },
})

// A followed channel's latest posts.
// A channel's posts, page after page (older ones before the first of the page).
const channelPosts =
  (username: string, before?: number) =>
  async (signal: AbortSignal): Promise<FeedPage> => {
    const page = await apiGet<TelegramPosts>(telegramApi.posts(username, { before }), signal)
    return {
      entries: page.posts.filter((post) => !post.is_service).map(telegramEntry),
      next: page.next_before ? channelPosts(username, page.next_before) : undefined,
    }
  }

export const telegramFeed: FeedLoader = (item, signal) =>
  item.kind === 'profile' ? channelPosts(item.key)(signal) : Promise.resolve({ entries: [] })
