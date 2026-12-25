import type { TikTokProfile, TikTokVideo } from '@social-apis/tiktok/api-types'
import { formatClock } from '../../lib/format'
import { definePost, defineProfile, type ProfileTab } from '../types'
import { tiktokApi } from './api'
import { tiktokEntry, videoPages } from './feed'
import { PlaylistGrid } from './Playlist'
import { StoriesTab, StoryAvatar } from './ProfileStories'
import { useProfileStories } from './stories'
import { t } from '../../lib/i18n'

export const tiktokProfile = defineProfile<TikTokProfile>({
  path: tiktokApi.user,
  view: (profile) => ({
    username: profile.username,
    name: profile.name,
    avatar: profile.avatar_url,
    verified: profile.is_verified,
    notes: profile.is_private ? [t('tiktok.private')] : [],
    bio: profile.bio,
    facts: [
      ...(profile.category ? [{ text: profile.category }] : []),
      ...(profile.website ? [{ text: profile.website.replace(/^https?:\/\//, ''), href: profile.website, icon: 'link' as const }] : []),
    ],
    stats: [
      { value: profile.followers, label: t('counts.followers') },
      { value: profile.following, label: t('counts.followingVerb') },
      { value: profile.likes, label: t('counts.likes') },
      { value: profile.videos, label: t('counts.videos') },
    ],
    url: profile.url,
    live: profile.live_room_id ? `${profile.url}/live` : null,
    closed: profile.is_private ? t('tiktok.privateVideos') : null,
  }),
  // «Historias» only when there are some: today's or kept in the archive.
  useTabs: (profile) => {
    const { all } = useProfileStories(profile.username, profile.has_stories)
    const user = { key: profile.username, image: profile.avatar_url }
    const tabs: ProfileTab[] = [
      {
        id: 'videos',
        label: t('net.videos'),
        path: tiktokApi.userVideos(profile.username),
        load: videoPages((cursor) => tiktokApi.userVideos(profile.username, cursor), user),
        empty: t('tiktok.noVideos'),
      },
      { id: 'stories', label: t('net.stories'), path: tiktokApi.userStories(profile.username), View: StoriesTab },
      {
        id: 'reposts',
        label: t('net.reposts'),
        path: tiktokApi.userReposts(profile.username),
        load: videoPages((cursor) => tiktokApi.userReposts(profile.username, cursor)),
        empty: t('tiktok.noReposts'),
        showAuthor: true,
      },
      { id: 'playlists', label: t('net.lists'), path: tiktokApi.userPlaylists(profile.username), View: PlaylistGrid },
    ]
    return tabs.filter((tab) => tab.id !== 'stories' || all.length > 0)
  },
  notFound: (username) => t('tiktok.profileNotFound', { username }),
  Avatar: StoryAvatar,
})

export const tiktokPost = definePost<TikTokVideo>({
  route: 'video/:id',
  path: ({ id }) => (id && /^\d{8,25}$/.test(id) ? tiktokApi.video(id) : null),
  view: (video) => ({
    entry: tiktokEntry(video),
    key: video.id,
    details: {
      place: video.location ? { label: video.location } : undefined,
      audio: video.music ? { title: video.music.title, artist: video.music.author } : undefined,
      facts: [
        ...(video.duration != null && video.kind === 'video' ? [`⏱ ${formatClock(video.duration)}`] : []),
        ...(video.kind === 'photos' ? [t('tiktok.photos', { count: video.images.length })] : []),
        ...(video.ai_generated ? [t('tiktok.ai')] : []),
        ...(video.is_ad ? [t('tiktok.ad')] : []),
      ],
      chips: video.hashtags.map((tag) => ({ label: `#${tag}`, to: `/tiktok/search?q=${encodeURIComponent(`#${tag}`)}` })),
      url: video.url,
    },
  }),
  notFound: t('tiktok.videoNotFound'),
  more: (video) =>
    video.author
      ? [
          {
            title: t('net.moreFrom', { username: video.author.username }),
            load: videoPages((cursor) => tiktokApi.userVideos(video.author!.username, cursor)),
            path: tiktokApi.userVideos(video.author.username),
            empty: t('net.noMoreVideos'),
          },
        ]
      : [],
  paths: ({ id }) => (id ? [tiktokApi.comments(id)] : []),
})
