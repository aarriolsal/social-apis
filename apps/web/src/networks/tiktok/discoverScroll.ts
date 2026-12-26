// How the «Discover» feed moves: one video per screen, one per gesture, and which one is on
// screen now.

import { useEffect, type RefObject } from 'react'

// Which video fills the feed now (more than half of it). `count`: how many there are, to watch
// the new ones too.
export const useCurrentInView = (feed: RefObject<HTMLElement | null>, count: number, setCurrent: (index: number) => void) => {
  useEffect(() => {
    const root = feed.current
    if (!root) return
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          if (entry.isIntersecting && entry.target instanceof HTMLElement) setCurrent(Number(entry.target.dataset.index))
      },
      { root, threshold: 0.6 },
    )
    for (const item of root.querySelectorAll('[data-index]')) observer.observe(item)
    return () => observer.disconnect()
  }, [count])
}

// The video `step` away from the one in place (false if there's none that way).
const moveBy = (root: HTMLElement, step: number) => {
  const slots = root.querySelectorAll<HTMLElement>('[data-index]')
  const now = Math.round(root.scrollTop / root.clientHeight)
  const next = Math.max(0, Math.min(slots.length - 1, now + step))
  if (next === now) return false
  root.scrollTo({ top: next * root.clientHeight, behavior: 'smooth' })
  return true
}

const KEY_STEPS: Record<string, number> = { ArrowDown: 1, PageDown: 1, ' ': 1, ArrowUp: -1, PageUp: -1 }

// The keys move it only while the feed fills the screen and nothing else has the focus.
const onKeyFor = (root: HTMLElement) => (event: KeyboardEvent) => {
  if (!root.contains(document.activeElement) && document.activeElement !== document.body) return
  const rect = root.getBoundingClientRect()
  if (rect.top > 100 || rect.bottom < innerHeight - 100) return
  const step = KEY_STEPS[event.key] ?? 0
  if (!step || (step < 0 && root.scrollTop <= 0)) return
  event.preventDefault()
  moveBy(root, step)
}

// A trackpad (or a fast wheel) sends many events per swipe: one video for all of them. The
// gesture ends when the wheel stops for a moment.
const onWheelFor = (root: HTMLElement, now: () => number) => {
  let gestureEnd = 0
  return (event: WheelEvent) => {
    if (event.target instanceof Element && event.target.closest('.post-layout-scroll')) return
    if (Math.abs(event.deltaY) < 4) return
    const step = event.deltaY > 0 ? 1 : -1
    if (step < 0 && root.scrollTop <= 0) return
    event.preventDefault()
    const at = now()
    const inGesture = at < gestureEnd
    gestureEnd = at + 250
    if (inGesture) return
    gestureEnd = at + 600
    // Not yet in place (coming down the page): the first gesture only brings it under the bar.
    const rect = root.getBoundingClientRect()
    if (step > 0 && rect.top > 70 && rect.bottom > innerHeight + 2) {
      window.scrollBy({ top: rect.top - 64, behavior: 'smooth' })
      return
    }
    moveBy(root, step)
  }
}

// One gesture, one video: the wheel (a mouse notch or a trackpad swipe) and the keys go to the
// next or previous one, whatever their size. Over the comments, the wheel scrolls them; up from
// the first video, the page.
export const useOneVideoPerGesture = (feed: RefObject<HTMLElement | null>, now = () => Date.now()) => {
  useEffect(() => {
    const root = feed.current
    if (!root) return
    const onWheel = onWheelFor(root, now)
    const onKey = onKeyFor(root)
    root.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('keydown', onKey)
    return () => {
      root.removeEventListener('wheel', onWheel)
      window.removeEventListener('keydown', onKey)
    }
  }, [])
}
