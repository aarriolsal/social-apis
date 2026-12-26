import { describe, expect, test } from 'bun:test'
import { withDom } from '../dom'

const load = withDom(async () => ({
  ...(await import('../../src/lib/videoPlayback')),
  ...(await import('@testing-library/react')),
}))

// A <video> that plays and pauses without a real media pipeline (happy-dom has none).
const fakeVideo = () => {
  const media = document.createElement('video')
  let paused = true
  Object.defineProperty(media, 'paused', { get: () => paused })
  media.play = () => {
    paused = false
    media.dispatchEvent(new Event('play'))
    return Promise.resolve()
  }
  media.pause = () => {
    paused = true
  }
  return media
}

const options = { initialSrc: null, autoPlay: false, gif: false, startMuted: false, playInView: false, startAt: 0 }

describe('the video player', () => {
  test('download: the file given, or the video itself (another site’s through the gateway); never a live', () => {
    const { fileOf } = load()
    expect(fileOf('/media/a.mp4', false)).toEqual({ href: '/media/a.mp4', name: 'video-1.mp4' })
    expect(fileOf('https://cdn.example/v.mp4', false)?.href).toStartWith('/api/download?url=https%3A%2F%2Fcdn.example')
    expect(fileOf('/media/a.mp4', false, { href: '/given', name: 'x.mp4' })).toEqual({ href: '/given', name: 'x.mp4' })
    expect(fileOf('/media/a.mp4', true)).toBeNull()
    expect(fileOf(null, false)).toBeNull()
  })

  test('a stream to load: asked for on play (started once it arrives); none or an error is a failure', async () => {
    const { usePlayer, renderHook, act, waitFor, cleanup } = load()
    let answer: Promise<string | null> = Promise.resolve('/live.m3u8')
    const { result } = renderHook(() => usePlayer({ ...options, load: () => answer }))
    expect(result.current.started).toBe(false)
    act(() => result.current.toggle())
    await waitFor(() => expect(result.current.src).toBe('/live.m3u8'))
    expect(result.current.started).toBe(true)
    expect(result.current.loading).toBe(false)

    answer = Promise.resolve(null)
    const empty = renderHook(() => usePlayer({ ...options, load: () => answer }))
    act(() => empty.result.current.toggle())
    await waitFor(() => expect(empty.result.current.failed).toBe(true))
    cleanup()
  })

  test('in the viewer (autoPlay) a stream is asked for at once', async () => {
    const { usePlayer, renderHook, waitFor, cleanup } = load()
    const { result } = renderHook(() => usePlayer({ ...options, autoPlay: true, load: () => Promise.reject(new Error('gone')) }))
    expect(result.current.loading).toBe(true)
    await waitFor(() => expect(result.current.failed).toBe(true))
    expect(result.current.loading).toBe(false)
    cleanup()
  })

  test('play and pause; a preview’s first click only turns the sound on', async () => {
    const { usePlayer, renderHook, act, cleanup } = load()
    const media = fakeVideo()
    const { result } = renderHook(() => usePlayer({ ...options, initialSrc: '/a.mp4', playInView: true }))
    result.current.video.current = media
    expect(result.current.muted).toBe(true)
    await act(async () => result.current.toggle())
    expect(media.paused).toBe(false)
    expect(result.current.muted).toBe(false)
    // That first click didn't pause it; the next one does.
    act(() => result.current.toggle())
    expect(media.paused).toBe(true)
    cleanup()
  })

  test('what the video tells: duration (going to where it was), position, loaded, playing', () => {
    const { usePlayer, renderHook, act, cleanup } = load()
    const media = fakeVideo()
    Object.defineProperty(media, 'duration', { value: 120 })
    Object.defineProperty(media, 'buffered', { value: { length: 1, end: () => 30 } })
    const { result } = renderHook(() => usePlayer({ ...options, initialSrc: '/a.mp4', startAt: 40 }))
    const event = { currentTarget: media } as never
    act(() => {
      result.current.events.onLoadedMetadata(event)
      result.current.events.onProgress(event)
      result.current.events.onPlay(event)
    })
    expect(media.currentTime).toBe(40)
    expect(result.current.duration).toBe(120)
    expect(result.current.buffered).toBe(30)
    expect(result.current.playing).toBe(true)
    result.current.video.current = media
    act(() => result.current.seek(500))
    expect(media.currentTime).toBe(120)
    act(() => result.current.events.onPause())
    expect(result.current.playing).toBe(false)
    act(() => result.current.events.onError())
    expect(result.current.failed).toBe(true)
    cleanup()
  })

  test('a live stream has no position to move to', () => {
    const { usePlayer, renderHook, act, cleanup } = load()
    const media = fakeVideo()
    Object.defineProperty(media, 'duration', { value: Infinity })
    const { result } = renderHook(() => usePlayer({ ...options, initialSrc: '/live' }))
    act(() => result.current.events.onLoadedMetadata({ currentTarget: media } as never))
    result.current.video.current = media
    act(() => result.current.seek(10))
    expect(result.current.live).toBe(true)
    expect(media.currentTime).toBe(0)
    cleanup()
  })

  test('one voice at a time: another one starting with sound pauses this one', () => {
    const { useOneVoice, announceSound, renderHook, cleanup } = load()
    const mine = fakeVideo()
    const other = fakeVideo()
    document.body.append(mine, other)
    void mine.play()
    const pausedByUser = { current: false }
    renderHook(() => useOneVoice({ current: mine }, pausedByUser))
    void other.play()
    announceSound(other)
    expect(mine.paused).toBe(true)
    expect(pausedByUser.current).toBe(true)
    mine.remove()
    other.remove()
    cleanup()
  })

  test('on screen it plays by itself (playInView), off screen it stops; not again once the person paused it', () => {
    const { useInView, renderHook, cleanup } = load()
    let report: (entries: { intersectionRatio: number; isIntersecting: boolean }[]) => void = () => {}
    const original = globalThis.IntersectionObserver
    globalThis.IntersectionObserver = class {
      constructor(callback: typeof report) {
        report = callback
      }
      observe() {}
      disconnect() {}
    } as never
    const media = fakeVideo()
    media.src = 'https://example.test/a.mp4'
    const pausedByUser = { current: false }
    let starts = 0
    renderHook(() =>
      useInView({
        box: { current: document.body },
        video: { current: media },
        gif: false,
        playInView: true,
        pausedByUser,
        onStart: () => starts++,
      }),
    )
    report([{ intersectionRatio: 0.8, isIntersecting: true }])
    expect(media.paused).toBe(false)
    expect(starts).toBe(1)
    report([{ intersectionRatio: 0, isIntersecting: false }])
    expect(media.paused).toBe(true)
    pausedByUser.current = true
    report([{ intersectionRatio: 0.8, isIntersecting: true }])
    expect(media.paused).toBe(true)
    globalThis.IntersectionObserver = original
    cleanup()
  })

  test('full screen: in and out, and whether it is', () => {
    const { useFullscreen, renderHook, act, cleanup } = load()
    const box = document.createElement('div')
    let requested = 0
    box.requestFullscreen = () => {
      requested++
      return Promise.resolve()
    }
    const { result } = renderHook(() => useFullscreen({ current: box }))
    act(() => result.current.toggle())
    expect(requested).toBe(1)
    expect(result.current.full).toBe(false)
    cleanup()
  })
})
