import { describe, expect, mock, test } from 'bun:test'
import { withDom } from '../../dom'

const load = withDom(async () => ({
  ...(await import('../../../src/networks/tiktok/storyViewer')),
  ...(await import('@testing-library/react')),
}))

// A video whose play() is refused the first time (no sound allowed), and then plays.
const video = (refuseFirst: boolean) => {
  const element = document.createElement('video')
  let calls = 0
  const play = mock(() => (calls++ === 0 && refuseFirst ? Promise.reject(new Error('NotAllowed')) : Promise.resolve()))
  const pause = mock()
  element.play = play as never
  element.pause = pause
  return { element, play, pause }
}

describe('the story viewer', () => {
  test('a video the browser won’t start with sound starts silent', async () => {
    const { playOrSilent } = load()
    const { element, play } = video(true)
    const silenced = mock()
    playOrSilent(element, silenced)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(element.muted).toBe(true)
    expect(silenced).toHaveBeenCalled()
    expect(play).toHaveBeenCalledTimes(2)
  })

  test('paused, the video stops; resumed, it plays', () => {
    const { usePlayback, renderHook, cleanup } = load()
    const { element, play, pause } = video(false)
    const { rerender } = renderHook(({ paused }) => usePlayback({ current: element }, { paused, index: 0, onSilenced: () => {} }), {
      initialProps: { paused: true },
    })
    expect(pause).toHaveBeenCalled()
    rerender({ paused: false })
    expect(play).toHaveBeenCalled()
    cleanup()
  })

  test('while open: Escape closes, the arrows go back or on, the page doesn’t scroll; then all as it was', () => {
    const { useViewerKeys, renderHook, cleanup } = load()
    const before = document.createElement('button')
    document.body.append(before)
    before.focus()
    const close = document.createElement('button')
    document.body.append(close)
    const go = mock()
    const onClose = mock()
    const { unmount } = renderHook(() => useViewerKeys({ go, onClose, closeButton: { current: close } }))
    expect(document.activeElement).toBe(close)
    expect(document.body.style.overflow).toBe('hidden')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(go.mock.calls).toEqual([[1], [-1]])
    expect(onClose).toHaveBeenCalledTimes(1)
    unmount()
    expect(document.body.style.overflow).toBe('')
    expect(document.activeElement).toBe(before)
    before.remove()
    close.remove()
    cleanup()
  })
})
