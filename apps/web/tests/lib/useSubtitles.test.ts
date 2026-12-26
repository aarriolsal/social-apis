import { describe, expect, test } from 'bun:test'
import { withDom } from '../dom'

// Choosing a language is also saved for the user (/api/me): no server here, it just says no.
const load = withDom(async () => {
  globalThis.fetch = Object.assign(() => Promise.resolve(new Response('{}', { status: 401 })), { preconnect: () => {} })
  return {
    ...(await import('../../src/lib/useSubtitles')),
    ...(await import('../../src/lib/preferences')),
    ...(await import('@testing-library/react')),
  }
})

const TRACKS = [
  { src: '/es.vtt', language: 'es-ES', label: 'Español' },
  { src: '/en.vtt', language: 'en', label: 'English' },
]

describe('subtitles', () => {
  test('the one last chosen, or one of its language; none when they were turned off', () => {
    const { preferredTrack, setPreference } = load()
    setPreference('subtitles', 'off')
    expect(preferredTrack(TRACKS)).toBeNull()
    setPreference('subtitles', 'en')
    expect(preferredTrack(TRACKS)).toBe(1)
    setPreference('subtitles', 'es-MX')
    expect(preferredTrack(TRACKS)).toBe(0)
    setPreference('subtitles', 'fr')
    expect(preferredTrack(TRACKS)).toBeNull()
  })

  test('asked for once it starts; then off, each language in turn, and off again, kept for next time', async () => {
    const { useSubtitles, setPreference, preferences, renderHook, act, waitFor, cleanup } = load()
    setPreference('subtitles', 'off')
    let asked = 0
    const ask = () => {
      asked++
      return Promise.resolve(TRACKS)
    }
    const video = { current: null }
    const { result, rerender } = renderHook(({ active }) => useSubtitles(video, ask, active), { initialProps: { active: false } })
    expect(asked).toBe(0)
    rerender({ active: true })
    await waitFor(() => expect(result.current.tracks).toHaveLength(2))
    expect(result.current.shown).toBeNull()
    act(() => result.current.next())
    expect(result.current.shown).toBe(0)
    expect(preferences().subtitles).toBe('es-ES')
    act(() => result.current.next())
    expect(result.current.shown).toBe(1)
    act(() => result.current.next())
    expect(result.current.shown).toBeNull()
    expect(preferences().subtitles).toBe('off')
    expect(asked).toBe(1)
    cleanup()
  })
})
