import { useEffect, useRef, useState } from 'react'
import { t } from '../lib/i18n'

// The end of a list that goes on by itself: when it comes near the screen, the next page
// loads (no button). While loading it says so; after an error, «Reintentar»; when there is
// nothing more, nothing. `onlyAfterScroll`: wait until the user scrolls (for networks that
// limit bursts of requests, so a page that fits on screen doesn't chain them).
export const LoadMore = ({
  hasMore,
  loading = false,
  error = null,
  onLoad,
  onlyAfterScroll = false,
  label = t('common.loadingEllipsis'),
}: {
  hasMore: boolean
  loading?: boolean
  error?: string | null
  onLoad: () => void
  onlyAfterScroll?: boolean
  label?: string
}) => {
  const sentinel = useRef<HTMLDivElement>(null)
  // Whether the user has tried to go down: scrolling, or — when everything fits on screen and
  // the page can't scroll — the wheel, a swipe or the keys that go down.
  const [armed, setArmed] = useState(!onlyAfterScroll)

  useEffect(() => {
    if (armed) return
    const arm = () => setArmed(true)
    const onKey = (event: KeyboardEvent) => {
      if (['ArrowDown', 'PageDown', 'End', ' '].includes(event.key)) arm()
    }
    // In capture: a box with its own scroll (a post's comments) scrolls without the page.
    window.addEventListener('scroll', arm, { passive: true, capture: true })
    window.addEventListener('wheel', arm, { passive: true })
    window.addEventListener('touchmove', arm, { passive: true })
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('scroll', arm, { capture: true })
      window.removeEventListener('wheel', arm)
      window.removeEventListener('touchmove', arm)
      window.removeEventListener('keydown', onKey)
    }
  }, [armed])

  // A new observer after every load: if the end is still on screen (a short page), it
  // reports so at once and the next page comes too.
  useEffect(() => {
    const target = sentinel.current
    if (!target || !hasMore || loading || error || !armed) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        // In this mode each page waits for the user to go down again.
        if (onlyAfterScroll) setArmed(false)
        onLoad()
      },
      // Inside a box with its own scroll, measured against that box (the margin wouldn't
      // reach past its edge otherwise).
      { root: target.closest('[data-scroll-root]'), rootMargin: '600px' },
    )
    observer.observe(target)
    return () => observer.disconnect()
  }, [hasMore, loading, error, armed, onlyAfterScroll, onLoad])

  if (!hasMore && !error) return null
  return (
    <div ref={sentinel} className="load-more" aria-live="polite">
      {error ? (
        <>
          <p className="error-text">{t('loadMore.failed', { error })}</p>
          <button type="button" className="primary-button" onClick={onLoad}>
            {t('common.retry')}
          </button>
        </>
      ) : (
        loading && <p className="muted load-more-status">{label}</p>
      )}
    </div>
  )
}
