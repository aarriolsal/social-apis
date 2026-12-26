import { describe, expect, mock, test } from 'bun:test'
import { withDom } from '../../dom'

const load = withDom(async () => ({
  ...(await import('../../../src/networks/tiktok/discoverScroll')),
  ...(await import('@testing-library/react')),
}))

// A feed of three videos, one screen each, in place at the top of the page.
const feed = () => {
  const root = document.createElement('div')
  for (const index of [0, 1, 2]) {
    const slot = document.createElement('div')
    slot.dataset.index = String(index)
    root.append(slot)
  }
  document.body.append(root)
  Object.defineProperty(root, 'clientHeight', { value: 800 })
  root.getBoundingClientRect = () => ({
    top: 0,
    bottom: innerHeight,
    left: 0,
    right: 0,
    width: 0,
    height: innerHeight,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  })
  const scrollTo = mock()
  root.scrollTo = scrollTo as never
  return { root, scrollTo }
}

const wheel = (target: Element, deltaY: number) =>
  target.dispatchEvent(new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true }))

describe('the «Discover» feed', () => {
  test('one gesture, one video: many wheel events of one swipe move it once', () => {
    const { useOneVideoPerGesture, renderHook, cleanup } = load()
    const { root, scrollTo } = feed()
    let now = 1000
    renderHook(() => useOneVideoPerGesture({ current: root }, () => now))
    wheel(root, 40)
    wheel(root, 40)
    expect(scrollTo).toHaveBeenCalledTimes(1)
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 800, behavior: 'smooth' })
    // The wheel stopped for a moment: the next swipe is another gesture.
    now += 1000
    wheel(root, 40)
    expect(scrollTo).toHaveBeenCalledTimes(2)
    cleanup()
    root.remove()
  })

  test('not up from the first video, nor a tiny wheel, nor over the comments', () => {
    const { useOneVideoPerGesture, renderHook, cleanup } = load()
    const { root, scrollTo } = feed()
    const comments = document.createElement('div')
    comments.className = 'post-layout-scroll'
    root.append(comments)
    renderHook(() => useOneVideoPerGesture({ current: root }, () => 1000))
    wheel(root, -40)
    wheel(root, 2)
    wheel(comments, 40)
    expect(scrollTo).not.toHaveBeenCalled()
    cleanup()
    root.remove()
  })

  test('the keys move it too, while it fills the screen', () => {
    const { useOneVideoPerGesture, renderHook, cleanup } = load()
    const { root, scrollTo } = feed()
    renderHook(() => useOneVideoPerGesture({ current: root }))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }))
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 800, behavior: 'smooth' })
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', cancelable: true }))
    expect(scrollTo).toHaveBeenCalledTimes(1)
    cleanup()
    root.remove()
  })

  test('which video is on screen: the one the observer says', () => {
    const { useCurrentInView, renderHook, cleanup } = load()
    const { root } = feed()
    let report: IntersectionObserverCallback = () => {}
    const observed: Element[] = []
    const original = globalThis.IntersectionObserver
    globalThis.IntersectionObserver = class {
      constructor(callback: IntersectionObserverCallback) {
        report = callback
      }
      observe(element: Element) {
        observed.push(element)
      }
      disconnect() {}
    } as never
    const setCurrent = mock()
    renderHook(() => useCurrentInView({ current: root }, 3, setCurrent))
    expect(observed).toHaveLength(3)
    report([{ isIntersecting: true, target: observed[2] } as never], {} as never)
    expect(setCurrent).toHaveBeenCalledWith(2)
    globalThis.IntersectionObserver = original
    cleanup()
    root.remove()
  })
})
