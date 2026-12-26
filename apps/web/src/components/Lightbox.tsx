import { useEffect, useRef, useState, type PointerEvent, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { useLocation } from 'react-router'
import { downloadHref, downloadName } from '../lib/download'
import { Icon } from './Icons'
import type { GalleryItem } from '../lib/feed'
import { isGif, isVideo } from '../lib/media'
import { VideoPlayer } from './VideoPlayer'
import { t } from '../lib/i18n'

// A photo in the viewer: a click zooms in (×2) on the point pressed; zoomed, dragging moves
// it, and a click (without dragging) leaves it as it was.
const ZoomableImage = ({ src }: { src: string }) => {
  // Zoomed: how far the photo is moved, in screen pixels (from its centre).
  const [offset, setOffset] = useState<{ x: number; y: number } | null>(null)
  const drag = useRef<{ x: number; y: number; from: { x: number; y: number }; moved: boolean } | null>(null)
  const [dragging, setDragging] = useState(false)

  // Never further than its edge: the zoomed photo always covers where it was.
  const clamp = (image: HTMLImageElement, x: number, y: number) => {
    const maxX = (image.offsetWidth * (ZOOM - 1)) / 2
    const maxY = (image.offsetHeight * (ZOOM - 1)) / 2
    return { x: Math.max(-maxX, Math.min(maxX, x)), y: Math.max(-maxY, Math.min(maxY, y)) }
  }

  const onPointerDown = (event: PointerEvent<HTMLImageElement>) => {
    // Zoomed, the viewer doesn't take a drag as a swipe to the next photo.
    if (!offset) return
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { x: event.clientX, y: event.clientY, from: offset, moved: false }
  }
  const onPointerMove = (event: PointerEvent<HTMLImageElement>) => {
    const start = drag.current
    if (!start) return
    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    if (!start.moved && Math.hypot(dx, dy) < 4) return
    start.moved = true
    setDragging(true)
    setOffset(clamp(event.currentTarget, start.from.x + dx, start.from.y + dy))
  }
  const onPointerUp = (event: PointerEvent<HTMLImageElement>) => {
    if (offset) event.stopPropagation()
    const start = drag.current
    drag.current = null
    setDragging(false)
    if (start?.moved) return
    if (offset) return setOffset(null)
    // The point pressed stays under the pointer: moved as far from the centre as it was, back.
    const box = event.currentTarget.getBoundingClientRect()
    const x = (box.left + box.width / 2 - event.clientX) * (ZOOM - 1)
    const y = (box.top + box.height / 2 - event.clientY) * (ZOOM - 1)
    setOffset(clamp(event.currentTarget, x, y))
  }

  return (
    <img
      className={`lightbox-image${offset ? ' zoomed' : ''}${dragging ? ' dragging' : ''}`}
      src={src}
      alt=""
      referrerPolicy="no-referrer"
      draggable={false}
      style={offset ? { transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${ZOOM})` } : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        drag.current = null
        setDragging(false)
      }}
    />
  )
}

const ZOOM = 2

// While open: the page behind doesn't scroll and the focus is on ✕; closed, both as they were.
const useModal = (closeButton: RefObject<HTMLButtonElement | null>) =>
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeButton.current?.focus()
    return () => {
      document.body.style.overflow = overflow
      previous?.focus?.()
    }
  }, [closeButton])

// Escape closes it; the arrows go through the photos and videos.
const useViewerKeys = (count: number, onClose: () => void, setIndex: (change: (current: number) => number) => void) =>
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
      else if (event.key === 'ArrowRight' && count > 1) setIndex((current) => (current + 1) % count)
      else if (event.key === 'ArrowLeft' && count > 1) setIndex((current) => (current - 1 + count) % count)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [count, onClose, setIndex])

// The one shown: a video plays (from where it was, if it was playing), a photo can be zoomed.
const Stage = ({
  item,
  index,
  startAt,
  url,
  name,
}: {
  item: GalleryItem
  index: number
  startAt: number
  url: string | null
  name: string
}) => {
  if (isVideo(item) && (item.url || item.load)) {
    const file = url ? downloadName(url, name, index, true) : null
    return (
      <VideoPlayer
        key={index}
        src={item.url}
        load={item.load}
        link={item.link}
        subtitles={item.subtitles}
        poster={item.thumbnail_url}
        autoPlay
        fit="contain"
        gif={isGif(item)}
        startAt={startAt}
        download={url && file ? { href: downloadHref(url, file), name: file } : undefined}
      />
    )
  }
  return url ? <ZoomableImage key={index} src={url} /> : null
}

// «Descargar» (photos: a video has its own, in its player) and ✕.
const TopBar = ({
  url,
  file,
  closeRef,
  onClose,
}: {
  url: string | null
  file: string | null
  closeRef: RefObject<HTMLButtonElement | null>
  onClose: () => void
}) => (
  <div className="lightbox-bar">
    {url && file && (
      <a className="lightbox-button" href={downloadHref(url, file)} download={file}>
        <Icon name="download" size={18} /> {t('common.download')}
      </a>
    )}
    <button ref={closeRef} type="button" className="lightbox-button lightbox-close" onClick={onClose} aria-label={t('common.close')}>
      <Icon name="close" size={22} />
    </button>
  </div>
)

// Previous and next, and which one of how many.
const Arrows = ({ index, count, go }: { index: number; count: number; go: (step: number) => void }) => (
  <>
    <button type="button" className="lightbox-arrow lightbox-prev" onClick={() => go(-1)} aria-label={t('common.previous')}>
      <Icon name="back" size={26} />
    </button>
    <button type="button" className="lightbox-arrow lightbox-next" onClick={() => go(1)} aria-label={t('common.next')}>
      <Icon name="chevron" size={26} />
    </button>
    <div className="lightbox-count" aria-live="polite">
      {index + 1} / {count}
    </div>
  </>
)

// The photos and videos of a post in big: one at a time, with arrows (and the keyboard or a
// swipe) to go through them, how many there are below, and «Descargar» and ✕ at the top.
// `aside`: shown on the right, as X does (the post and its comments); not on small screens.
export const Lightbox = ({
  media,
  start,
  startAt = 0,
  name,
  aside,
  onClose,
}: {
  media: GalleryItem[]
  start: number
  // Second the opened video was at (it goes on from there).
  startAt?: number
  name: string
  aside?: ReactNode
  onClose: () => void
}) => {
  const [index, setIndex] = useState(start)
  const closeButton = useRef<HTMLButtonElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const swipe = useRef<number | null>(null)
  const item = media[index]
  const count = media.length
  const go = (step: number) => setIndex((current) => (current + step + count) % count)

  // A link in the aside (an author, a hashtag) leaves the page: the viewer goes with it.
  const { pathname } = useLocation()
  const openedAt = useRef(pathname)
  useEffect(() => {
    if (pathname !== openedAt.current) onClose()
  }, [pathname, onClose])

  // Only one video plays at a time: the ones on the page stop while the viewer is open.
  useEffect(() => {
    for (const video of document.querySelectorAll('video')) if (!root.current?.contains(video)) video.pause()
  }, [index])

  useModal(closeButton)
  useViewerKeys(count, onClose, setIndex)

  if (!item) return null
  // Streams loaded on play (lives) are not files: nothing to download.
  const url = item.load ? null : (item.url ?? item.thumbnail_url)
  const video = isVideo(item)

  return createPortal(
    <div
      ref={root}
      className={aside ? 'lightbox has-aside' : 'lightbox'}
      role="dialog"
      aria-modal="true"
      aria-label={t('lightbox.item', { index: index + 1, count })}
    >
      <div
        className="lightbox-main"
        onClick={(event) => event.target === event.currentTarget && onClose()}
        onPointerDown={(event) => {
          swipe.current = event.clientX
        }}
        onPointerUp={(event) => {
          if (swipe.current === null || count < 2) return
          const moved = event.clientX - swipe.current
          swipe.current = null
          if (Math.abs(moved) > 60) go(moved < 0 ? 1 : -1)
        }}
      >
        <TopBar
          url={video ? null : url}
          file={url ? downloadName(url, name, index, video) : null}
          closeRef={closeButton}
          onClose={onClose}
        />

        <div className="lightbox-stage" onClick={(event) => event.target === event.currentTarget && onClose()}>
          <Stage item={item} index={index} startAt={index === start ? startAt : 0} url={url} name={name} />
        </div>

        {count > 1 && <Arrows index={index} count={count} go={go} />}
      </div>
      {aside && <aside className="lightbox-aside">{aside}</aside>}
    </div>,
    document.body,
  )
}
