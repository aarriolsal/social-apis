import type { TikTokCommentReplies, TikTokComments, TikTokVideo } from '@social-apis/tiktok/apiTypes'
import type { GalleryItem, CommentPage, FeedComment, FeedEntry, FeedLoader, FeedSource } from '../../lib/feed'
import { apiGet } from '../../lib/api'
import { languageName } from '../../lib/media'
import { tiktokApi } from './api'
import { t } from '../../lib/i18n'

// A video plays through the app (TikTok serves it only with its cookies); photo posts are photos.
const media = (video: TikTokVideo): GalleryItem[] =>
  video.kind === 'photos'
    ? video.images.map((url) => ({ type: 'image', url, thumbnail_url: null, width: null, height: null }))
    : [
        {
          type: 'video',
          url: tiktokApi.media(video.id),
          thumbnail_url: video.cover_url,
          width: video.width ?? 9,
          height: video.height ?? 16,
          // TikTok gives them with the video (WebVTT), served by this app for the player.
          subtitles: async () =>
            video.subtitles
              .filter((subtitle) => !subtitle.format || subtitle.format === 'webvtt')
              .map((subtitle) => ({
                src: tiktokApi.subtitles(video.id, subtitle.language),
                language: subtitle.language,
                label: languageName(subtitle.language),
              })),
        },
      ]

// Who made it; `fallback` when TikTok leaves the author out.
const authorOf = (video: TikTokVideo, fallback?: { key: string; image?: string | null }): FeedEntry['author'] => ({
  name: video.author?.name ?? fallback?.key ?? 'TikTok',
  handle: video.author?.username ?? fallback?.key ?? null,
  avatar: video.author?.avatar_url ?? fallback?.image ?? null,
  verified: Boolean(video.author?.is_verified),
})

// A TikTok video in a timeline. `fallback`: who to show when TikTok leaves out the author.
export const tiktokEntry = (video: TikTokVideo, fallback?: { key: string; image?: string | null }): FeedEntry => ({
  id: video.id,
  network: 'tiktok',
  path: `/tiktok/video/${video.id}`,
  author: authorOf(video, fallback),
  text: video.description,
  created_at: video.created_at,
  media: media(video),
  cover: video.cover_url,
  likes: video.stats.likes,
  replies: video.stats.comments,
  views: video.stats.plays,
  extra: [
    { icon: 'share', label: t('counts.shares'), value: video.stats.shares },
    { icon: 'bookmark', label: t('counts.saves'), value: video.stats.saves },
  ],
  pinned: video.is_pinned,
  format: video.kind === 'photos' ? 'photos' : 'video',
  duration: video.kind === 'video' ? video.duration : null,
  loadComments: tiktokComments(video.id),
})

const commentOf = (video: string, comment: TikTokComments['comments'][number]): FeedComment => ({
  id: comment.id,
  author: {
    name: comment.author?.name ?? t('tiktok.anonymous'),
    handle: comment.author?.username ?? null,
    avatar: comment.author?.avatar_url ?? null,
    verified: false,
  },
  text: comment.text,
  created_at: comment.created_at,
  likes: comment.likes,
  replies: comment.replies,
  likedByAuthor: comment.liked_by_author,
  loadReplies: comment.replies ? commentReplies(video, comment.id) : undefined,
})

// A comment's replies, 20 a page: one that answers another reply says to whom.
const commentReplies =
  (video: string, comment: string, cursor?: string) =>
  async (signal: AbortSignal): Promise<CommentPage> => {
    const page = await apiGet<TikTokCommentReplies>(tiktokApi.commentReplies(video, comment, cursor), signal)
    return {
      comments: page.comments.map((reply) => ({
        ...commentOf(video, reply),
        loadReplies: undefined,
        replyTo: reply.reply_to?.username ? `@${reply.reply_to.username}` : null,
      })),
      next: page.next_cursor && page.comments.length ? commentReplies(video, comment, page.next_cursor) : undefined,
    }
  }

// A video's comments, 20 a page.
export const tiktokComments =
  (id: string, cursor?: string) =>
  async (signal: AbortSignal): Promise<CommentPage> => {
    const page = await apiGet<TikTokComments>(tiktokApi.comments(id, cursor), signal)
    return {
      comments: page.comments.map((comment) => commentOf(id, comment)),
      next: page.next_cursor && page.comments.length ? tiktokComments(id, page.next_cursor) : undefined,
    }
  }

type VideoPage = { videos: TikTokVideo[]; next_cursor: string | null }

// Videos of an endpoint page after page (a profile's, its reposts, a playlist): `pathFor(cursor)`
// is where each page is. `fallback`: who to show when TikTok leaves out the author.
export const videoPages =
  (pathFor: (cursor?: string) => string, fallback?: { key: string; image?: string | null }, cursor?: string): FeedSource =>
  async (signal) => {
    const page = await apiGet<VideoPage>(pathFor(cursor), signal)
    return {
      entries: page.videos.map((video) => tiktokEntry(video, fallback)),
      next: page.next_cursor ? videoPages(pathFor, fallback, page.next_cursor) : undefined,
    }
  }

export const tiktokFeed: FeedLoader = (item, signal) =>
  item.kind === 'profile' ? videoPages((cursor) => tiktokApi.userVideos(item.key, cursor), item)(signal) : Promise.resolve({ entries: [] })
