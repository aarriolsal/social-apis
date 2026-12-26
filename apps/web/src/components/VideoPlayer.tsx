import { type KeyboardEvent, type ReactNode } from 'react'
import { Icon } from './Icons'
import { PlayerControls } from './PlayerControls'
import { PlayerProgress } from './PlayerProgress'
import { playerButtons } from './playerButtons'
import type { SubtitleTrack } from '../lib/media'
import { useSubtitles } from '../lib/useSubtitles'
import { t } from '../lib/i18n'
import { usePreferences } from '../lib/preferences'
import { fileOf, usePlayer, type PlayerOptions } from '../lib/videoPlayback'

type VideoPlayerProps = {
  src: string | null
  // When there's no `src`: asks for it on play.
  load?: () => Promise<string | null>
  // Where to see it when it can't play here.
  link?: string
  poster?: string | null
  ratio?: string
  autoPlay?: boolean
  gif?: boolean
  // cover: fills its box (a tile); contain: whole video (the viewer, a single video).
  fit?: 'cover' | 'contain'
  // Second to start from (going on where the same video was, e.g. opening the viewer).
  startAt?: number
  // Starts without sound (browsers only let videos start by themselves when silent).
  startMuted?: boolean
  // Plays (silent) while it's on screen and stops when it leaves, like the networks' feeds.
  playInView?: boolean
  // «Descargar» in the controls: where and with what file name.
  download?: { href: string; name: string }
  // «Ver en grande» in the controls (the viewer, with the post beside): the second it was at.
  onExpand?: (at: number) => void
  // Its subtitles, asked for once it starts: «CC» in the controls when there are any.
  subtitles?: () => Promise<SubtitleTrack[]>
}

// Only `playInView` depends on the person: in a list it plays by itself only if they want that.
const optionsOf = (props: VideoPlayerProps, autoplay: boolean): PlayerOptions => ({
  initialSrc: props.src,
  load: props.load,
  autoPlay: props.autoPlay ?? false,
  gif: props.gif ?? false,
  startMuted: props.startMuted ?? false,
  playInView: Boolean(props.playInView) && autoplay,
  startAt: props.startAt ?? 0,
})

// Keys on the player: space or k plays and pauses, the arrows move 5 s, m the sound, f full
// screen, c the subtitles. Inside the viewer the arrows move between items, not in the video.
const onPlayerKey = (event: KeyboardEvent, keys: Record<string, () => void>) => {
  const action = keys[event.key]
  if (!action) return
  event.preventDefault()
  if (event.key.startsWith('Arrow')) event.stopPropagation()
  action()
}

// The video couldn't play here: a link to see it where it is.
const PlayerFailed = ({ ratio, href }: { ratio?: string; href?: string }) => (
  <div className="player player-failed" style={{ aspectRatio: ratio }}>
    <span>{t('player.cannotPlay')}</span>
    <a href={href} target="_blank" rel="noreferrer noopener" className="text-button">
      <Icon name="external" size={14} /> {t('player.openApart')}
    </a>
  </div>
)

// The subtitle line being said, as plain text: the tags a cue may carry (voices, italics) are left out.
const Cue = ({ cue }: { cue: string }) => (
  <div className="player-cue" aria-live="off">
    <span>{cue.replace(/<[^>]+>/g, '')}</span>
  </div>
)

// The big play button over the cover (a spinner while its stream is asked for).
const BigPlay = ({ loading, onClick }: { loading: boolean; onClick: () => void }) => (
  <button type="button" className="player-big-play" onClick={onClick} aria-label={t('player.play')} disabled={loading}>
    {loading ? <span className="player-spinner" aria-label={t('common.loading')} /> : <Icon name="play" size={30} filled />}
  </button>
)

const PlayButton = ({ playing, onClick }: { playing: boolean; onClick: () => void }) => (
  <button type="button" onClick={onClick} aria-label={playing ? t('player.pause') : t('player.play')}>
    <Icon name={playing ? 'pause' : 'play'} size={18} filled={!playing} />
  </button>
)

// What goes over the video: the subtitle, the GIF badge, and (not on a GIF) the big play
// button while stopped and the controls once started.
const Overlays = ({
  cue,
  gif,
  playing,
  started,
  loading,
  onPlay,
  controls,
}: {
  cue: string | null
  gif: boolean
  playing: boolean
  started: boolean
  loading: boolean
  onPlay: () => void
  controls: ReactNode
}) => (
  <>
    {cue && <Cue cue={cue} />}
    {gif && <span className="player-badge">{t('player.gif')}</span>}
    {!gif && !playing && <BigPlay loading={loading} onClick={onPlay} />}
    {!gif && started && controls}
  </>
)

type Player = ReturnType<typeof usePlayer>
type Subtitles = Pick<ReturnType<typeof useSubtitles>, 'tracks' | 'shown' | 'next'>

const boxClass = (fit: VideoPlayerProps['fit'], { playing, started }: Player, gif: boolean) =>
  `player player-${fit ?? 'cover'}${playing ? ' playing' : ''}${started ? ' started' : ''}${gif ? ' player-gif' : ''}`

// The bar once started: position, play, and the buttons (sound, subtitles, download, «Ver en
// grande», full screen). In full screen «Ver en grande» has nothing to add: hidden.
const ControlsBar = ({
  player,
  subtitles,
  download,
  onExpand,
}: {
  player: Player
  subtitles: Subtitles
  download: VideoPlayerProps['download']
  onExpand: VideoPlayerProps['onExpand']
}) => {
  const { video } = player
  const expand =
    onExpand && !player.full
      ? () => {
          video.current?.pause()
          onExpand(video.current?.currentTime ?? 0)
        }
      : undefined
  const controls = playerButtons({
    muted: player.muted,
    onSound: player.toggleSound,
    tracks: subtitles.tracks,
    shown: subtitles.shown,
    onSubtitles: subtitles.next,
    file: fileOf(player.src, player.live, download),
    onExpand: expand,
    full: player.full,
    onFullscreen: player.toggleFullscreen,
  })
  return (
    <PlayerControls
      track={
        <PlayerProgress
          live={player.live}
          current={player.current}
          duration={player.duration}
          buffered={player.buffered}
          onSeek={player.seek}
        />
      }
      play={<PlayButton playing={player.playing} onClick={player.toggle} />}
      controls={controls}
    />
  )
}

const preloadOf = ({ autoPlay, gif, playInView }: PlayerOptions) => (autoPlay || gif ? 'auto' : playInView ? 'metadata' : 'none')

// The app's own video player: the cover with a big play button in the middle, then the
// video right there with its controls (play, position, time, sound, full screen). `gif`:
// plays by itself, looping and silent, without controls (as the networks show GIFs).
// `playInView`: plays silent while it's on screen (a timeline); the first click turns the
// sound on, the next ones pause and play.
export const VideoPlayer = (props: VideoPlayerProps) => {
  const { autoplay } = usePreferences()
  const options = optionsOf(props, autoplay)
  const { gif } = options
  const player = usePlayer(options)
  const { video, toggle, toggleSound, toggleFullscreen } = player
  const { tracks, shown, cue, next: nextSubtitles } = useSubtitles(video, props.subtitles, player.started && !gif)
  const keys: Record<string, () => void> = {
    ' ': toggle,
    k: toggle,
    ArrowRight: () => player.seek(player.current + 5),
    ArrowLeft: () => player.seek(player.current - 5),
    m: toggleSound,
    f: toggleFullscreen,
    c: () => tracks.length > 0 && nextSubtitles(),
  }

  if (player.failed) return <PlayerFailed ratio={props.ratio} href={props.link ?? player.src ?? undefined} />

  return (
    <div
      ref={player.box}
      className={boxClass(props.fit, player, gif)}
      style={{ aspectRatio: props.ratio }}
      tabIndex={gif ? undefined : 0}
      onKeyDown={gif ? undefined : (event) => onPlayerKey(event, keys)}
    >
      <video
        ref={video}
        src={player.src ?? undefined}
        poster={props.poster ?? undefined}
        preload={preloadOf(options)}
        // A stream loaded by pressing play starts as soon as it arrives.
        autoPlay={options.autoPlay || gif || (Boolean(props.load) && player.started)}
        loop={gif}
        muted={player.muted}
        playsInline
        onClick={gif ? undefined : toggle}
        {...player.events}
      >
        {tracks.map((track) => (
          <track key={track.src} kind="subtitles" src={track.src} srcLang={track.language} label={track.label} />
        ))}
      </video>
      <Overlays
        cue={cue}
        gif={gif}
        playing={player.playing}
        started={player.started}
        loading={player.loading}
        onPlay={toggle}
        controls={
          <ControlsBar
            player={player}
            subtitles={{ tracks, shown, next: nextSubtitles }}
            download={props.download}
            onExpand={props.onExpand}
          />
        }
      />
    </div>
  )
}
