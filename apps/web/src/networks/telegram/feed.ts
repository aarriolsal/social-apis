import type { TelegramComments, TelegramPost, TelegramPosts, TelegramSearch } from '@social-apis/telegram/apiTypes'
import type { GalleryItem, CommentPage, FeedComment, FeedEntry, FeedLoader, FeedPage, FeedSource } from '../../lib/feed'
import { apiGet } from '../../lib/api'
import { telegramApi } from './api'
import { resolveTelegramLink } from './links'
import { t } from '../../lib/i18n'

// Photos and videos of a post (videos Telegram only plays in its app show their cover).
export const telegramMedia = (post: TelegramPost): GalleryItem[] =>
  post.media.map((item) => ({
    type: item.type === 'photo' || !item.url ? 'photo' : 'video',
    url: item.type === 'photo' ? item.url : (item.url ?? item.thumbnail_url),
    thumbnail_url: item.thumbnail_url,
    width: item.width,
    height: item.height,
  }))

// What a post says, also when it is only a link card or a file.
const postText = (post: TelegramPost) =>
  post.text || post.link_preview?.title || post.document?.title || post.poll?.question || (post.incomplete ? t('telegram.onlyInApp') : '')

const commentOf = (comment: TelegramComments['comments'][number]): FeedComment => ({
  id: String(comment.id),
  author: { name: comment.author.name, handle: null, avatar: comment.author.photo_url, verified: false },
  // People's profiles are only on Telegram (the app opens channels).
  url: comment.author.url,
  text: comment.text,
  media: comment.media.map((item) => ({ ...item, type: 'photo' })),
  replyTo: comment.reply_to_author,
  created_at: comment.created_at,
  likes: null,
  reactions: comment.reactions.map((reaction) => ({ emoji: reaction.emoji ?? '✨', count: reaction.count })),
})

// A post's comments (its discussion group's last ones), or why there are none.
export const telegramComments =
  (channel: string, id: number | string) =>
  async (signal: AbortSignal): Promise<CommentPage> => {
    const data = await apiGet<TelegramComments>(telegramApi.comments(channel, id, 100), signal)
    return {
      comments: data.comments.map(commentOf),
      total: data.total,
      note: data.available ? t('telegram.noComments') : t('telegram.noDiscussion'),
    }
  }

// A link of a post: inside the app when it's a Telegram channel or post.
const linkOf = (preview: NonNullable<TelegramPost['link_preview']>): FeedEntry['link'] =>
  preview.url
    ? {
        url: preview.url,
        title: preview.title ?? preview.description,
        domain: preview.site ?? new URL(preview.url).hostname.replace(/^www\./, ''),
        image: preview.image_url,
        to: resolveTelegramLink(preview.url),
      }
    : null

// Files, voice notes and places it carries.
const attachmentsOf = (post: TelegramPost): NonNullable<FeedEntry['attachments']> => [
  ...(post.document
    ? [
        {
          icon: post.document.kind === 'audio' ? '🎵' : '📄',
          title: post.document.title ?? t('telegram.file'),
          detail: post.document.extra,
          href: post.url,
        },
      ]
    : []),
  ...(post.voice?.url ? [{ icon: '🎤', title: t('telegram.voice'), href: post.url, audio: post.voice.url }] : []),
  ...(post.location?.url ? [{ icon: '📍', title: t('telegram.location'), href: post.location.url }] : []),
]

// A channel's post, wherever it's shown.
// The message a post answers, in the same channel.
const answered = (channel: string, id: number) => ({
  id: String(id),
  handle: channel,
  load: async (signal: AbortSignal) => telegramEntry(await apiGet<TelegramPost>(telegramApi.post(channel, id), signal)),
})

export const telegramEntry = (post: TelegramPost): FeedEntry => ({
  id: String(post.id),
  network: 'telegram',
  path: `/telegram/@${post.channel}/${post.id}`,
  author: { name: post.author.name, handle: post.channel, avatar: post.author.photo_url, verified: false },
  text: postText(post),
  created_at: post.created_at,
  // A sticker is its picture.
  media: [
    ...telegramMedia(post),
    ...(post.sticker?.image_url
      ? [{ type: 'photo' as const, url: post.sticker.image_url, thumbnail_url: null, width: 160, height: 160 }]
      : []),
  ],
  cover: null,
  likes: null,
  reactions: post.reactions.map((reaction) => ({ emoji: reaction.paid ? '⭐' : (reaction.emoji ?? '✨'), count: reaction.count })),
  replies: null,
  views: post.views,
  edited: post.edited,
  link: post.link_preview ? linkOf(post.link_preview) : null,
  poll: post.poll
    ? {
        question: post.poll.question ?? '',
        kind: post.poll.type,
        options: post.poll.options.map((option) => ({ text: option.text ?? '', percent: option.percent })),
        voters: post.poll.voters,
      }
    : null,
  attachments: attachmentsOf(post),
  buttons: post.links,
  forwardedFrom: post.forwarded_from?.name
    ? {
        name: post.forwarded_from.author ? `${post.forwarded_from.name} (${post.forwarded_from.author})` : post.forwarded_from.name,
        path: post.forwarded_from.username ? `/telegram/@${post.forwarded_from.username}` : null,
      }
    : null,
  replyTo: post.reply_to?.id ? answered(post.channel, post.reply_to.id) : null,
  notice: post.incomplete ? t('telegram.incompleteNotice') : null,
  loadComments: telegramComments(post.channel, post.id),
})

// A channel's posts, page after page (older ones before the first of the page).
export const channelPosts =
  (username: string, before?: number) =>
  async (signal: AbortSignal): Promise<FeedPage> => {
    const page = await apiGet<TelegramPosts>(telegramApi.posts(username, { before }), signal)
    return postsPage(page, (next) => channelPosts(username, next))
  }

// The posts of a channel whose search matches, page after page.
export const channelSearch =
  (username: string, query: string, before?: number) =>
  async (signal: AbortSignal): Promise<FeedPage> =>
    postsPage(await apiGet<TelegramSearch>(telegramApi.search(username, query, before), signal), (next) =>
      channelSearch(username, query, next),
    )

const postsPage = (page: Pick<TelegramPosts, 'posts' | 'next_before'>, nextOf: (before: number) => FeedSource): FeedPage => {
  return {
    // Telegram gives them oldest first.
    entries: page.posts
      .filter((post) => !post.is_service)
      .map(telegramEntry)
      .reverse(),
    next: page.next_before && page.posts.length ? nextOf(page.next_before) : undefined,
  }
}

export const telegramFeed: FeedLoader = (item, signal) =>
  item.kind === 'profile' ? channelPosts(item.key)(signal) : Promise.resolve({ entries: [] })
