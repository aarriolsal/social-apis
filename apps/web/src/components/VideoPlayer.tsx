import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { Icon } from './Icons'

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
export const VideoPlayer = ({
  src,
  poster,
  ratio,
  autoPlay = false,
  gif = false,
  fit = 'cover',
  startAt = 0,
}: {
  src: string
  poster?: string | null
  ratio?: string
  autoPlay?: boolean
  gif?: boolean
  // cover: fills its box (a tile); contain: whole video (the viewer, a single video).
  fit?: 'cover' | 'contain'
  // Second to start from (going on where the same video was, e.g. opening the viewer).
  startAt?: number
}) => {
  const box = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const [started, setStarted] = useState(autoPlay || gif)
  const [playing, setPlaying] = useState(false)
  const [current, setCurrent] = useState(0)
  const [duration, setDuration] = useState(0)
  const [buffered, setBuffered] = useState(0)
  const [muted, setMuted] = useState(gif)
  const [failed, setFailed] = useState(false)

  // Stop when it leaves the screen (scrolling a timeline), like the networks do.
  useEffect(() => {
    const element = box.current
    if (!element || gif) return
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) video.current?.pause()
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [gif])

  const toggle = () => {
    const element = video.current
    if (!element) return
    setStarted(true)
    if (element.paused) void element.play().catch(() => setFailed(true))
    else element.pause()
  }

  const seek = (to: number) => {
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
      m: () => setMuted((value) => !value),
      f: fullscreen,
    }
    const action = keys[event.key]
    if (!action) return
    event.preventDefault()
    // Inside the viewer, the arrows move between items, not inside the video.
    if (event.key.startsWith('Arrow')) event.stopPropagation()
    action()
  }

  if (failed)
    return (
      <div className="player player-failed" style={{ aspectRatio: ratio }}>
        <span>Este vídeo no se puede reproducir aquí.</span>
        <a href={src} target="_blank" rel="noreferrer noopener" className="text-button">
          <Icon name="external" size={14} /> Abrirlo aparte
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
        src={src}
        poster={poster ?? undefined}
        preload={autoPlay || gif ? 'auto' : 'none'}
        autoPlay={autoPlay || gif}
        loop={gif}
        muted={muted}
        playsInline
        onClick={gif ? undefined : toggle}
        onPlay={() => setPlaying(true)}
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
      />
      {gif && <span className="player-badge">GIF</span>}
      {!gif && !playing && (
        <button type="button" className="player-big-play" onClick={toggle} aria-label="Reproducir">
          <Icon name="play" size={30} filled />
        </button>
      )}
      {!gif && started && (
        <div className="player-controls" onClick={(event) => event.stopPropagation()}>
          <button type="button" onClick={toggle} aria-label={playing ? 'Pausa' : 'Reproducir'}>
            <Icon name={playing ? 'pause' : 'play'} size={18} filled={!playing} />
          </button>
          <span className="player-time">
            {time(current)} / {time(duration)}
          </span>
          <div className="player-track">
            <span className="player-buffered" style={{ width: `${duration ? (buffered / duration) * 100 : 0}%` }} />
            <input
              type="range"
              min={0}
              max={duration || 0}
              step={0.1}
              value={current}
              onChange={(event) => seek(Number(event.target.value))}
              aria-label="Posición"
              style={{ '--progress': `${duration ? (current / duration) * 100 : 0}%` } as CSSProperties}
            />
          </div>
          <button type="button" onClick={() => setMuted((value) => !value)} aria-label={muted ? 'Activar sonido' : 'Silenciar'}>
            <Icon name={muted ? 'mute' : 'volume'} size={18} />
          </button>
          <button type="button" onClick={fullscreen} aria-label="Pantalla completa">
            <Icon name="fullscreen" size={18} />
          </button>
        </div>
      )}
    </div>
  )
}
