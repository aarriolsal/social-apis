import type { TikTokProfile, TikTokVideo } from '@social-apis/tiktok/api-types'
import { formatClock } from '../../lib/format'
import { definePost, defineProfile, type ProfileTab } from '../types'
import { tiktokApi } from './api'
import { tiktokEntry, videoPages } from './feed'
import { PlaylistGrid } from './Playlist'
import { StoriesTab, StoryAvatar } from './ProfileStories'
import { useProfileStories } from './stories'

export const tiktokProfile = defineProfile<TikTokProfile>({
  path: tiktokApi.user,
  view: (profile) => ({
    username: profile.username,
    name: profile.name,
    avatar: profile.avatar_url,
    verified: profile.is_verified,
    notes: profile.is_private ? ['🔒 Cuenta privada'] : [],
    bio: profile.bio,
    facts: [
      ...(profile.category ? [{ text: profile.category }] : []),
      ...(profile.website ? [{ text: profile.website.replace(/^https?:\/\//, ''), href: profile.website, icon: 'link' as const }] : []),
    ],
    stats: [
      { value: profile.followers, label: 'seguidores' },
      { value: profile.following, label: 'siguiendo' },
      { value: profile.likes, label: 'me gusta' },
      { value: profile.videos, label: 'vídeos' },
    ],
    url: profile.url,
    live: profile.live_room_id ? `${profile.url}/live` : null,
    closed: profile.is_private ? 'Los vídeos de esta cuenta son privados.' : null,
  }),
  // «Historias» only when there are some: today's or kept in the archive.
  useTabs: (profile) => {
    const { all } = useProfileStories(profile.username, profile.has_stories)
    const user = { key: profile.username, image: profile.avatar_url }
    const tabs: ProfileTab[] = [
      {
        id: 'videos',
        label: 'Vídeos',
        path: tiktokApi.userVideos(profile.username),
        load: videoPages((cursor) => tiktokApi.userVideos(profile.username, cursor), user),
        empty: 'Este perfil no tiene vídeos públicos.',
      },
      { id: 'stories', label: 'Historias', path: tiktokApi.userStories(profile.username), View: StoriesTab },
      {
        id: 'reposts',
        label: 'Reposts',
        path: tiktokApi.userReposts(profile.username),
        load: videoPages((cursor) => tiktokApi.userReposts(profile.username, cursor)),
        empty: 'Este perfil no ha reposteado nada.',
        showAuthor: true,
      },
      { id: 'playlists', label: 'Listas', path: tiktokApi.userPlaylists(profile.username), View: PlaylistGrid },
    ]
    return tabs.filter((tab) => tab.id !== 'stories' || all.length > 0)
  },
  notFound: (username) => `TikTok no tiene una cuenta pública @${username}: puede que no exista o esté bloqueada.`,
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
        ...(video.kind === 'photos' ? [`🖼 ${video.images.length} fotos`] : []),
        ...(video.ai_generated ? ['Generado con IA'] : []),
        ...(video.is_ad ? ['Anuncio'] : []),
      ],
      chips: video.hashtags.map((tag) => ({ label: `#${tag}`, to: `/tiktok/search?q=${encodeURIComponent(`#${tag}`)}` })),
      files: video.subtitles.map((subtitle) => ({ label: subtitle.language, href: subtitle.url })),
      url: video.url,
    },
  }),
  notFound: 'Este vídeo no existe, es privado o lo han borrado.',
  more: (video) =>
    video.author
      ? [
          {
            title: `Más de @${video.author.username}`,
            load: videoPages((cursor) => tiktokApi.userVideos(video.author!.username, cursor)),
            path: tiktokApi.userVideos(video.author.username),
            empty: 'No tiene más vídeos públicos.',
          },
        ]
      : [],
  paths: ({ id }) => (id ? [tiktokApi.comments(id)] : []),
})
