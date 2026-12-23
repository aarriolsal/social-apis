// TikTok's videos and profiles in the common shape that is kept (see `store` in ./api).
import type { PostRecord, ProfileRecord } from '@social-apis/core/server'
import type { TikTokExplore, TikTokProfile, TikTokSearchUser } from './api-types'

type Video = TikTokExplore['videos'][number]

export const tiktokVideo = (video: Video): PostRecord => ({
  network: 'tiktok',
  externalId: video.id,
  author: video.author
    ? { username: video.author.username, name: video.author.name, avatarUrl: video.author.avatar_url, verified: video.author.is_verified }
    : null,
  text: video.description,
  createdAt: video.created_at,
  url: video.url,
  path: `/tiktok/video/${video.id}`,
  // TikTok's files only play with its cookies: the cover, and the app's own address.
  media:
    video.kind === 'photos'
      ? video.images.map((url) => ({ type: 'photo', url, thumbnailUrl: null }))
      : [{ type: 'video', url: `/api/tiktok/videos/${video.id}/media`, thumbnailUrl: video.cover_url }],
  likes: video.stats.likes,
  replies: video.stats.comments,
  reposts: video.stats.shares,
  views: video.stats.plays,
  hashtags: video.hashtags,
})

export const tiktokProfile = (profile: TikTokProfile | TikTokSearchUser): ProfileRecord => ({
  network: 'tiktok',
  username: profile.username,
  externalId: 'id' in profile ? profile.id : null,
  name: profile.name,
  bio: profile.bio,
  avatarUrl: profile.avatar_url,
  url: 'url' in profile ? profile.url : `https://www.tiktok.com/@${profile.username}`,
  verified: profile.is_verified,
  followers: profile.followers,
  following: 'following' in profile ? profile.following : null,
  postsCount: 'videos' in profile ? profile.videos : null,
})
