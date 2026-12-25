import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { Icon } from './Icons'
import { PlayerControls, type PlayerControl } from './PlayerControls'
import { downloadHref, downloadName } from '../lib/download'
import type { SubtitleTrack } from '../lib/media'
import { t } from '../lib/i18n'
import { preferences, setPreference, usePreferences } from '../lib/preferences'

const time = (seconds: number) => {
  if (!Number.isFinite(seconds)) return '0:00'
  const whole = Math.floor(seconds)
  const hours = Math.floor(whole / 3600)
  const minutes = Math.floor((whole % 3600) / 60)
  const rest = String(whole % 60).padStart(2, '0')
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`
}

// The app's own video player: the cover with a big play button in the middle, then the
// video right there with its controls (play, position, time, sound, full screen). `gif`:
// plays by itself, looping and silent, without controls (as the networks show GIFs).
// `playInView`: plays silent while it's on screen (a timeline); the first click turns the
// sound on, the next ones pause and play.

// Players with sound: when one starts, the others with sound stop (one voice at a time).
const SOUND_EVENT = 'player:sound'
// Which of a video's tracks to show by itself: the one last chosen (or of its language), if any.
const preferredTrack = (tracks: SubtitleTrack[]) => {
  // The language last chosen ('off': none), for the next videos.
  const chosen = preferences().subtitles
  if (chosen === 'off') return null
  const base = (code: string) => code.split('-')[0].toLowerCase().slice(0, 2)
  const index = tracks.findIndex((track) => track.language === chosen)
  const near = index >= 0 ? index : tracks.findIndex((track) => base(track.language) === base(chosen))
  return near >= 0 ? near : null
}
export const VideoPlayer = ({
  src: initialSrc,
  load,
  link,
  poster,
  ratio,
  autoPlay = false,
  gif = false,
  fit = 'cover',
  startAt = 0,
  startMuted = false,
  playInView: playInList = false,
  download,
  onExpand,
  subtitles,
}: {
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
}) => {
  // In a list it plays by itself only if the user wants that.
  const { autoplay } = usePreferences()
  const playInView = playInList && autoplay
  const box = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const [started, setStarted] = useState(autoPlay || gif)
  const [playing, setPlaying] = useState(false)
  const [current, setCurrent] = useState(0)
  const [duration, setDuration] = useState(0)
  const [buffered, setBuffered] = useState(0)
  const [muted, setMuted] = useState(gif || startMuted || playInView)
  // Playing by itself, silent, until the first click (that one only turns the sound on).
  const [preview, setPreview] = useState(playInView && Boolean(initialSrc))
  // Paused by the person: not started again by scrolling back to it.
  const pausedByUser = useRef(false)
  const [failed, setFailed] = useState(false)
  const [src, setSrc] = useState(initialSrc)
  // In the viewer (autoPlay), a stream to load is asked for at once.
  const [loading, setLoading] = useState(Boolean(autoPlay && !initialSrc && load))

  const resolve = async () => {
    if (!load) return
    setLoading(true)
    try {
      const found = await load()
      if (!found) return setFailed(true)
      setStarted(true)
      setSrc(found)
    } catch {
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!autoPlay || initialSrc || !load) return
    let cancelled = false
    load()
      .then((found) => {
        if (cancelled) return
        if (found) setSrc(found)
        else setFailed(true)
      })
      .catch(() => !cancelled && setFailed(true))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [autoPlay, initialSrc, load])

  const [tracks, setTracks] = useState<SubtitleTrack[]>([])
  const [shown, setShown] = useState<number | null>(null)
  useEffect(() => {
    if (!started || !subtitles || gif) return
    let cancelled = false
    subtitles()
      .then((found) => {
        if (cancelled) return
        setTracks(found)
        setShown(preferredTrack(found))
      })
      // Without subtitles it plays the same: no «CC».
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [started, subtitles, gif])
  // The chosen one is read here, not drawn by the browser (it would go under the controls): its
  // current lines go in the player, above them, in full screen too.
  const [cue, setCue] = useState('')
  useEffect(() => {
    const list = video.current?.textTracks
    if (!list) return
    for (let index = 0; index < list.length; index++) list[index].mode = index === shown ? 'hidden' : 'disabled'
    const track = shown === null ? null : list[shown]
    setCue('')
    if (!track) return
    const onChange = () =>
      setCue(
        Array.from(track.activeCues ?? [])
          .map((item) => (item instanceof VTTCue ? item.text : ''))
          .join('\n'),
      )
    track.addEventListener('cuechange', onChange)
    onChange()
    return () => track.removeEventListener('cuechange', onChange)
  }, [shown, tracks])
  // Off, then each language in turn.
  const nextSubtitles = () => {
    const next = shown === null ? 0 : shown + 1 < tracks.length ? shown + 1 : null
    setShown(next)
    setPreference('subtitles', next === null ? 'off' : tracks[next].language)
  }

  // In full screen «Ver en grande» has nothing to add: hidden.
  const [full, setFull] = useState(false)
  useEffect(() => {
    const onChange = () => setFull(document.fullscreenElement !== null && document.fullscreenElement === box.current)
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  // Stop when it leaves the screen (scrolling a timeline), like the networks do; with
  // `playInView`, start (silent) when most of it is on screen.
  useEffect(() => {
    const element = box.current
    if (!element || gif) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        const media = video.current
        if (!media) return
        if (playInView && entry.intersectionRatio >= 0.6) {
          if (media.paused && !pausedByUser.current && media.src) {
            setStarted(true)
            // Browsers refuse it with sound and no click: then it just waits for play.
            media.play().catch(() => undefined)
          }
        } else if (!entry.isIntersecting || playInView) media.pause()
      },
      { threshold: playInView ? [0, 0.6] : 0 },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [gif, playInView])

  // Only one with sound at a time.
  useEffect(() => {
    const onSound = (event: Event) => {
      const media = video.current
      if (media && event.target !== media && !media.muted && !media.paused) {
        pausedByUser.current = true
        media.pause()
      }
    }
    document.addEventListener(SOUND_EVENT, onSound)
    return () => document.removeEventListener(SOUND_EVENT, onSound)
  }, [])

  const toggle = () => {
    if (!src) return void (loading || resolve())
    const element = video.current
    if (!element) return
    setStarted(true)
    // The first click on a video playing by itself: the sound, it goes on playing.
    if (preview) {
      setPreview(false)
      setMuted(false)
      if (element.paused) void element.play().catch(() => setFailed(true))
      return
    }
    pausedByUser.current = !element.paused
    if (element.paused) void element.play().catch(() => setFailed(true))
    else element.pause()
  }

  // A live stream has no end: no position to move to, only «en directo».
  const live = duration === Infinity
  // «Descargar» always, but on a live on air (a stream, not a file): where it was given, or the
  // video itself (through the gateway when it's another site's).
  const fileName = src ? downloadName(src, 'video', 0, true) : ''
  const file = live ? null : (download ?? (src ? { href: downloadHref(src, fileName), name: fileName } : null))

  // The time under the mouse on the position bar (and where, to show it there).
  const [hover, setHover] = useState<{ left: number; at: number } | null>(null)

  const seek = (to: number) => {
    if (live) return
    if (video.current) video.current.currentTime = Math.max(0, Math.min(duration || 0, to))
  }

  const fullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void box.current?.requestFullscreen?.()
  }

  const onKey = (event: KeyboardEvent) => {
    if (gif) return
    const keys: Record<string, () => void> = {
      ' ': toggle,
      k: toggle,
      ArrowRight: () => seek(current + 5),
      ArrowLeft: () => seek(current - 5),
      m: () => {
        setPreview(false)
        setMuted((value) => !value)
      },
      f: fullscreen,
      c: () => tracks.length > 0 && nextSubtitles(),
    }
    const action = keys[event.key]
    if (!action) return
    event.preventDefault()
    // Inside the viewer, the arrows move between items, not inside the video.
    if (event.key.startsWith('Arrow')) event.stopPropagation()
    action()
  }

  // Its buttons, most important first: those not `important` go to «⋯» when they don't fit.
  const controls: PlayerControl[] = [
    {
      id: 'sound',
      label: muted ? t('player.unmute') : t('player.mute'),
      icon: muted ? 'mute' : 'volume',
      important: true,
      onSelect: () => {
        setPreview(false)
        setMuted((value) => !value)
      },
    },
    ...(tracks.length > 0
      ? [
          {
            id: 'subtitles',
            label: shown === null ? t('player.subtitles') : t('player.subtitlesOn', { name: tracks[shown].label }),
            title:
              shown === null
                ? t('player.subtitlesList', { names: tracks.map((track) => track.label).join(', ') })
                : tracks.length > 1
                  ? t('player.subtitlesNext', { name: tracks[shown].label })
                  : t('player.subtitlesOn', { name: tracks[shown].label }),
            icon: 'subtitles' as const,
            important: false,
            pressed: shown !== null,
            className: shown === null ? 'player-cc' : 'player-cc active',
            onSelect: nextSubtitles,
          },
        ]
      : []),
    ...(file
      ? [{ id: 'download', label: t('common.download'), icon: 'download' as const, important: false, href: file.href, download: file.name }]
      : []),
    ...(onExpand && !full
      ? [
          {
            id: 'expand',
            label: t('gallery.expand'),
            icon: 'expand' as const,
            important: true,
            onSelect: () => {
              video.current?.pause()
              onExpand(video.current?.currentTime ?? 0)
            },
          },
        ]
      : []),
    {
      id: 'fullscreen',
      label: full ? t('player.exitFullscreen') : t('player.fullscreen'),
      icon: 'fullscreen',
      important: false,
      onSelect: fullscreen,
    },
  ]

  if (failed)
    return (
      <div className="player player-failed" style={{ aspectRatio: ratio }}>
        <span>{t('player.cannotPlay')}</span>
        <a href={link ?? src ?? undefined} target="_blank" rel="noreferrer noopener" className="text-button">
          <Icon name="external" size={14} /> {t('player.openApart')}
        </a>
      </div>
    )

  return (
    <div
      ref={box}
      className={`player player-${fit}${playing ? ' playing' : ''}${started ? ' started' : ''}${gif ? ' player-gif' : ''}`}
      style={{ aspectRatio: ratio }}
      tabIndex={gif ? undefined : 0}
      onKeyDown={onKey}
    >
      <video
        ref={video}
        src={src ?? undefined}
        poster={poster ?? undefined}
        preload={autoPlay || gif ? 'auto' : playInView ? 'metadata' : 'none'}
        // A stream loaded by pressing play starts as soon as it arrives.
        autoPlay={autoPlay || gif || (Boolean(load) && started)}
        loop={gif}
        muted={muted}
        playsInline
        onClick={gif ? undefined : toggle}
        onPlay={(event) => {
          setPlaying(true)
          if (!event.currentTarget.muted) event.currentTarget.dispatchEvent(new Event(SOUND_EVENT, { bubbles: true }))
        }}
        onVolumeChange={(event) => {
          const media = event.currentTarget
          if (!media.muted && !media.paused) media.dispatchEvent(new Event(SOUND_EVENT, { bubbles: true }))
        }}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(event) => setCurrent(event.currentTarget.currentTime)}
        onLoadedMetadata={(event) => {
          setDuration(event.currentTarget.duration)
          if (startAt > 0 && startAt < event.currentTarget.duration) event.currentTarget.currentTime = startAt
        }}
        onProgress={(event) => {
          const ranges = event.currentTarget.buffered
          if (ranges.length) setBuffered(ranges.end(ranges.length - 1))
        }}
        onError={() => setFailed(true)}
      >
        {tracks.map((track) => (
          <track key={track.src} kind="subtitles" src={track.src} srcLang={track.language} label={track.label} />
        ))}
      </video>
      {cue && (
        <div className="player-cue" aria-live="off">
          {/* Plain text: the tags a cue may carry (voices, italics) are left out. */}
          <span>{cue.replace(/<[^>]+>/g, '')}</span>
        </div>
      )}
      {gif && <span className="player-badge">{t('player.gif')}</span>}
      {!gif && !playing && (
        <button type="button" className="player-big-play" onClick={toggle} aria-label={t('player.play')} disabled={loading}>
          {loading ? <span className="player-spinner" aria-label={t('common.loading')} /> : <Icon name="play" size={30} filled />}
        </button>
      )}
      {!gif && started && (
        <PlayerControls
          track={
            live ? (
              <div className="player-progress">
                <span className="player-live">{t('player.live')}</span>
              </div>
            ) : (
              <div className="player-progress">
                <span className="player-time">{time(current)}</span>
                <div
                  className="player-track"
                  onPointerMove={(event) => {
                    if (event.pointerType !== 'mouse' || !duration) return
                    const rect = event.currentTarget.getBoundingClientRect()
                    const at = Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1)
                    setHover({ left: at * rect.width, at: at * duration })
                  }}
                  onPointerLeave={() => setHover(null)}
                >
                  <span className="player-buffered" style={{ width: `${duration ? (buffered / duration) * 100 : 0}%` }} />
                  <input
                    type="range"
                    min={0}
                    max={duration || 0}
                    step={0.1}
                    value={current}
                    onChange={(event) => seek(Number(event.target.value))}
                    aria-label={t('player.position')}
                    aria-valuetext={t('player.positionText', { current: time(current), duration: time(duration) })}
                    style={{ '--progress': `${duration ? (current / duration) * 100 : 0}%` } as CSSProperties}
                  />
                  {/* Where a click would take it. */}
                  {hover && (
                    <span className="player-hover-time" style={{ left: `${hover.left}px` }} aria-hidden="true">
                      {time(hover.at)}
                    </span>
                  )}
                </div>
                <span className="player-time">{time(duration)}</span>
              </div>
            )
          }
          play={
            <button type="button" onClick={toggle} aria-label={playing ? t('player.pause') : t('player.play')}>
              <Icon name={playing ? 'pause' : 'play'} size={18} filled={!playing} />
            </button>
          }
          controls={controls}
        />
      )}
    </div>
  )
}
