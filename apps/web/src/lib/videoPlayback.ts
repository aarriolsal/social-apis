// How the app's video player behaves around the video itself: where its stream comes from,
// full screen, playing while on screen, and one voice at a time.
import { useEffect, useRef, useState, type RefObject, type SyntheticEvent } from 'react'
import { downloadHref, downloadName } from './download'

// Players with sound: when one starts, the others with sound stop (one voice at a time).
export const SOUND_EVENT = 'player:sound'

// The video's address: given, or asked for (`load`) on play. In the viewer (autoPlay) a
// stream to load is asked for at once. `play`: ask now (the person pressed play); `onFound`
// once there is one.
export const useStreamSource = ({
  initialSrc,
  load,
  autoPlay,
}: {
  initialSrc: string | null
  load?: () => Promise<string | null>
  autoPlay: boolean
}) => {
  const [src, setSrc] = useState(initialSrc)
  const [failed, setFailed] = useState(false)
  const [loading, setLoading] = useState(Boolean(autoPlay && !initialSrc && load))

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

  const play = async (onFound: () => void) => {
    if (!load) return
    setLoading(true)
    try {
      const found = await load()
      if (!found) return setFailed(true)
      onFound()
      setSrc(found)
    } catch {
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }

  return { src, failed, setFailed, loading, play }
}

// Whether the box is in full screen, and going in or out of it.
export const useFullscreen = (box: RefObject<HTMLElement | null>) => {
  const [full, setFull] = useState(false)
  useEffect(() => {
    const onChange = () => setFull(document.fullscreenElement !== null && document.fullscreenElement === box.current)
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [box])
  const toggle = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void box.current?.requestFullscreen?.()
  }
  return { full, toggle }
}

// Stops when it leaves the screen (scrolling a timeline), like the networks do; with
// `playInView`, starts (silent) when most of it is on screen, unless the person paused it.
export const useInView = ({
  box,
  video,
  gif,
  playInView,
  pausedByUser,
  onStart,
}: {
  box: RefObject<HTMLElement | null>
  video: RefObject<HTMLVideoElement | null>
  gif: boolean
  playInView: boolean
  pausedByUser: RefObject<boolean>
  onStart: () => void
}) => {
  // The latest one, without a new observer when only it changes (a new one each render).
  const started = useRef(onStart)
  started.current = onStart
  useEffect(() => {
    const element = box.current
    if (!element || gif) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        const media = video.current
        if (!media) return
        if (playInView && entry.intersectionRatio >= 0.6) {
          if (!media.paused || pausedByUser.current || !media.src) return
          started.current()
          // Browsers refuse it with sound and no click: then it just waits for play.
          media.play().catch(() => undefined)
        } else if (!entry.isIntersecting || playInView) media.pause()
      },
      { threshold: playInView ? [0, 0.6] : 0 },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [box, video, gif, playInView, pausedByUser])
}

// Only one with sound at a time: another one starting with sound pauses this one (as if the
// person had, so scrolling back doesn't start it again).
export const useOneVoice = (video: RefObject<HTMLVideoElement | null>, pausedByUser: RefObject<boolean>) =>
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
  }, [video, pausedByUser])

// Tells the others it plays with sound.
export const announceSound = (media: HTMLVideoElement) => {
  if (!media.muted && !media.paused) media.dispatchEvent(new Event(SOUND_EVENT, { bubbles: true }))
}

// «Descargar» always, but on a live on air (a stream, not a file): where it was given, or the
// video itself (through the gateway when it's another site's).
export const fileOf = (src: string | null, live: boolean, download?: { href: string; name: string }) => {
  if (live) return null
  if (download) return download
  if (!src) return null
  const name = downloadName(src, 'video', 0, true)
  return { href: downloadHref(src, name), name }
}

type VideoEvent = SyntheticEvent<HTMLVideoElement>

// What the <video> tells: playing or not, where it is, how long it is (going to `startAt`
// once known), how much is loaded, and that it can't play.
const mediaEvents = ({
  startAt,
  setPlaying,
  setCurrent,
  setDuration,
  setBuffered,
  fail,
}: {
  startAt: number
  setPlaying: (playing: boolean) => void
  setCurrent: (at: number) => void
  setDuration: (duration: number) => void
  setBuffered: (at: number) => void
  fail: () => void
}) => ({
  onPlay: (event: VideoEvent) => {
    setPlaying(true)
    announceSound(event.currentTarget)
  },
  onVolumeChange: (event: VideoEvent) => announceSound(event.currentTarget),
  onPause: () => setPlaying(false),
  onTimeUpdate: (event: VideoEvent) => setCurrent(event.currentTarget.currentTime),
  onLoadedMetadata: (event: VideoEvent) => {
    const { duration } = event.currentTarget
    setDuration(duration)
    if (startAt > 0 && startAt < duration) event.currentTarget.currentTime = startAt
  },
  onProgress: (event: VideoEvent) => {
    const ranges = event.currentTarget.buffered
    if (ranges.length) setBuffered(ranges.end(ranges.length - 1))
  },
  onError: fail,
})

// Play or pause. The first click on a video playing by itself (a preview) only turns the
// sound on: it goes on playing. A pause by the person is remembered, so scrolling back to it
// doesn't start it again.
const playOrPause = (
  element: HTMLVideoElement,
  {
    preview,
    endPreview,
    pausedByUser,
    fail,
  }: { preview: boolean; endPreview: () => void; pausedByUser: RefObject<boolean>; fail: () => void },
) => {
  if (preview) endPreview()
  else pausedByUser.current = !element.paused
  if (element.paused) void element.play().catch(fail)
  else if (!preview) element.pause()
}

export type PlayerOptions = {
  initialSrc: string | null
  load?: () => Promise<string | null>
  autoPlay: boolean
  gif: boolean
  startMuted: boolean
  playInView: boolean
  startAt: number
}

// Everything the app's player knows of its video and does with it.
export const usePlayer = ({ initialSrc, load, autoPlay, gif, startMuted, playInView, startAt }: PlayerOptions) => {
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
  const stream = useStreamSource({ initialSrc, load, autoPlay })
  const fullscreen = useFullscreen(box)
  const start = () => setStarted(true)
  useInView({ box, video, gif, playInView, pausedByUser, onStart: start })
  useOneVoice(video, pausedByUser)
  const fail = () => stream.setFailed(true)
  // A live stream has no end: no position to move to, only «en directo».
  const live = duration === Infinity

  const toggle = () => {
    if (!stream.src) return void (stream.loading || stream.play(start))
    const element = video.current
    if (!element) return
    start()
    const endPreview = () => {
      setPreview(false)
      setMuted(false)
    }
    playOrPause(element, { preview, endPreview, pausedByUser, fail })
  }
  const seek = (to: number) => {
    if (!live && video.current) video.current.currentTime = Math.max(0, Math.min(duration || 0, to))
  }
  const toggleSound = () => {
    setPreview(false)
    setMuted((value) => !value)
  }

  return {
    box,
    video,
    ...stream,
    started,
    playing,
    current,
    duration,
    buffered,
    muted,
    live,
    full: fullscreen.full,
    toggle,
    seek,
    toggleSound,
    toggleFullscreen: fullscreen.toggle,
    events: mediaEvents({ startAt, setPlaying, setCurrent, setDuration, setBuffered, fail }),
  }
}
