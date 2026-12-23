import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { downloadHref, downloadName } from '../lib/download'
import { Icon } from './Icons'
import type { GalleryItem } from './MediaGallery'
import { isGif, isVideo } from '../lib/media'
import { VideoPlayer } from './VideoPlayer'

// The photos and videos of a post in big: one at a time, with arrows (and the keyboard or a
// swipe) to go through them, how many there are below, and «Descargar» and ✕ at the top.
export const Lightbox = ({
  media,
  start,
  startAt = 0,
  name,
  onClose,
}: {
  media: GalleryItem[]
  start: number
  // Second the opened video was at (it goes on from there).
  startAt?: number
  name: string
  onClose: () => void
}) => {
  const [index, setIndex] = useState(start)
  const closeButton = useRef<HTMLButtonElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const swipe = useRef<number | null>(null)
  const item = media[index]
  const count = media.length
  const go = (step: number) => setIndex((current) => (current + step + count) % count)

  // Only one video plays at a time: the ones on the page stop while the viewer is open.
  useEffect(() => {
    for (const video of document.querySelectorAll('video')) if (!root.current?.contains(video)) video.pause()
  }, [index])

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeButton.current?.focus()
    return () => {
      document.body.style.overflow = overflow
      previous?.focus?.()
    }
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
      else if (event.key === 'ArrowRight' && count > 1) setIndex((current) => (current + 1) % count)
      else if (event.key === 'ArrowLeft' && count > 1) setIndex((current) => (current - 1 + count) % count)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [count, onClose])

  if (!item) return null
  // Streams loaded on play (lives) are not files: nothing to download.
  const url = item.load ? null : (item.url ?? item.thumbnail_url)
  const video = isVideo(item)

  return createPortal(
    <div
      ref={root}
      className="lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={`Foto o vídeo ${index + 1} de ${count}`}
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
      <div className="lightbox-bar">
        {url && (
          <a
            className="lightbox-button"
            href={downloadHref(url, downloadName(url, name, index, video))}
            download={downloadName(url, name, index, video)}
          >
            <Icon name="download" size={18} /> Descargar
          </a>
        )}
        <button ref={closeButton} type="button" className="lightbox-button lightbox-close" onClick={onClose} aria-label="Cerrar">
          <Icon name="close" size={22} />
        </button>
      </div>

      <div className="lightbox-stage" onClick={(event) => event.target === event.currentTarget && onClose()}>
        {video && (item.url || item.load) ? (
          <VideoPlayer
            key={index}
            src={item.url}
            load={item.load}
            link={item.link}
            poster={item.thumbnail_url}
            autoPlay
            fit="contain"
            gif={isGif(item)}
            startAt={index === start ? startAt : 0}
          />
        ) : (
          url && <img key={index} className="lightbox-image" src={url} alt="" referrerPolicy="no-referrer" />
        )}
      </div>

      {count > 1 && (
        <>
          <button type="button" className="lightbox-arrow lightbox-prev" onClick={() => go(-1)} aria-label="Anterior">
            <Icon name="back" size={26} />
          </button>
          <button type="button" className="lightbox-arrow lightbox-next" onClick={() => go(1)} aria-label="Siguiente">
            <Icon name="chevron" size={26} />
          </button>
          <div className="lightbox-count" aria-live="polite">
            {index + 1} / {count}
          </div>
        </>
      )}
    </div>,
    document.body,
  )
}
