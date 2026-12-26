// What the story viewer does around the picture: playing the video (silent if the browser
// won't let it start with sound), the keys, and the page under it while it's open.

import { useEffect, useRef, type RefObject } from 'react'

// Browsers may not let a video start with sound: then it starts silent (a button turns it on).
export const playOrSilent = (video: HTMLVideoElement, onSilenced: () => void) => {
  video.play().catch(() => {
    video.muted = true
    onSilenced()
    void video.play().catch(() => {})
  })
}

// Pausing and resuming the current story's video (and starting the next one's).
export const usePlayback = (
  videoRef: RefObject<HTMLVideoElement | null>,
  { paused, index, onSilenced }: { paused: boolean; index: number; onSilenced: () => void },
) => {
  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    if (paused) video.pause()
    else if (video.paused && !video.ended) playOrSilent(video, onSilenced)
  }, [paused, index])
}

// While it's open: Escape closes it, the arrows go back or on, the page under it doesn't scroll
// and its videos stop; on closing, the focus goes back where it was.
export const useViewerKeys = ({
  go,
  onClose,
  closeButton,
}: {
  go: (step: number) => void
  onClose: () => void
  closeButton: RefObject<HTMLButtonElement | null>
}) => {
  // Read by the key handler, which is set up once.
  const goRef = useRef(go)
  useEffect(() => {
    goRef.current = go
  })
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeButton.current?.focus()
    for (const video of document.querySelectorAll('video')) video.pause()
    const steps: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
      else if (steps[event.key]) goRef.current(steps[event.key])
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      previous?.focus?.()
    }
  }, [onClose])
}
