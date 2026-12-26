// The buttons of the app's video player besides play, most important first: those not
// `important` go to «⋯» when they don't fit (lib/playerControls.ts).
import { t } from '../lib/i18n'
import type { SubtitleTrack } from '../lib/media'
import type { PlayerControl } from './PlayerControls'

type Buttons = {
  muted: boolean
  onSound: () => void
  tracks: SubtitleTrack[]
  shown: number | null
  onSubtitles: () => void
  // Null: nothing to download (a live on air is a stream, not a file).
  file: { href: string; name: string } | null
  // Missing: no «Ver en grande» (none asked for, or already in full screen).
  onExpand?: () => void
  full: boolean
  onFullscreen: () => void
}

const subtitlesTitle = (tracks: SubtitleTrack[], shown: number | null) => {
  if (shown === null) return t('player.subtitlesList', { names: tracks.map((track) => track.label).join(', ') })
  const name = tracks[shown].label
  return tracks.length > 1 ? t('player.subtitlesNext', { name }) : t('player.subtitlesOn', { name })
}

const subtitlesButton = (tracks: SubtitleTrack[], shown: number | null, onSelect: () => void): PlayerControl => ({
  id: 'subtitles',
  label: shown === null ? t('player.subtitles') : t('player.subtitlesOn', { name: tracks[shown].label }),
  title: subtitlesTitle(tracks, shown),
  icon: 'subtitles',
  important: false,
  pressed: shown !== null,
  className: shown === null ? 'player-cc' : 'player-cc active',
  onSelect,
})

export const playerButtons = ({
  muted,
  onSound,
  tracks,
  shown,
  onSubtitles,
  file,
  onExpand,
  full,
  onFullscreen,
}: Buttons): PlayerControl[] => [
  {
    id: 'sound',
    label: muted ? t('player.unmute') : t('player.mute'),
    icon: muted ? 'mute' : 'volume',
    important: true,
    onSelect: onSound,
  },
  ...(tracks.length > 0 ? [subtitlesButton(tracks, shown, onSubtitles)] : []),
  ...(file
    ? [{ id: 'download', label: t('common.download'), icon: 'download' as const, important: false, href: file.href, download: file.name }]
    : []),
  ...(onExpand ? [{ id: 'expand', label: t('gallery.expand'), icon: 'expand' as const, important: true, onSelect: onExpand }] : []),
  {
    id: 'fullscreen',
    label: full ? t('player.exitFullscreen') : t('player.fullscreen'),
    icon: 'fullscreen',
    important: false,
    onSelect: onFullscreen,
  },
]
