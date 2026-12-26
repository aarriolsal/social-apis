import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import type { TikTokExplore, TikTokVideo } from '@social-apis/tiktok/apiTypes'
import { Avatar, VerifiedBadge } from '../../components/Avatar'
import { Icon } from '../../components/Icons'
import { MediaGallery } from '../../components/MediaGallery'
import { RichText } from '../../components/RichText'
import { VideoPlayer } from '../../components/VideoPlayer'
import { apiGet } from '../../lib/api'
import { formatCount, formatFullCount, formatRelative } from '../../lib/format'
import { tiktokApi } from './api'
import { TIKTOK_LINKS } from './shared'
import { CommentList } from '../../components/library/CommentList'
import { tiktokComments } from './feed'
import { t } from '../../lib/i18n'
import { errorMessage } from '../../lib/errors'

// Videos left ahead before asking for more.
const AHEAD = 3

const Stat = ({ icon, value, label }: { icon: 'play' | 'heart' | 'reply' | 'share'; value: number | null; label: string }) =>
  value == null ? null : (
    <span title={`${formatFullCount(value)} ${label}`}>
      <Icon name={icon} size={16} /> {formatCount(value)}
    </span>
  )

// One video of the feed as its own page would show it: the video big, its description under it
// and its comments beside (only near the one on screen: each one is a request to TikTok).
const FeedVideo = ({ video, near }: { video: TikTokVideo; near: boolean }) => (
  <article className="tt-feed-item">
    <div className="tt-feed-main">
      <div className="tt-feed-media">
        {video.kind === 'photos' ? (
          <MediaGallery
            media={video.images.map((url) => ({ type: 'image', url, thumbnail_url: null, width: null, height: null }))}
            name={`tiktok-${video.id}`}
          />
        ) : (
          <VideoPlayer
            src={tiktokApi.media(video.id)}
            poster={video.cover_url}
            playInView
            fit="contain"
            download={{ href: tiktokApi.media(video.id), name: `tiktok-${video.author?.username ?? 'video'}-${video.id}.mp4` }}
          />
        )}
      </div>
      <div className="tt-feed-info">
        {video.author && (
          <Link to={`/tiktok/@${video.author.username}`} className="tt-feed-author">
            <Avatar src={video.author.avatar_url} name={video.author.username} size={36} />
            <strong>{video.author.name}</strong>
            {video.author.is_verified && <VerifiedBadge />}
            <span className="muted">@{video.author.username}</span>
          </Link>
        )}
        {video.description && <RichText text={video.description} links={TIKTOK_LINKS} />}
        <p className="tt-feed-stats">
          <Stat icon="play" value={video.stats.plays} label={t('counts.plays')} />
          <Stat icon="heart" value={video.stats.likes} label={t('counts.likes')} />
          <Stat icon="reply" value={video.stats.comments} label={t('counts.comments')} />
          <Stat icon="share" value={video.stats.shares} label={t('counts.timesShared')} />
          {video.created_at && <span className="muted">{formatRelative(video.created_at)}</span>}
          <Link to={`/tiktok/video/${video.id}`} className="tt-feed-open">
            {t('net.open')}
          </Link>
        </p>
      </div>
    </div>
    <aside className="tt-feed-comments" aria-label={t('common.comments')}>
      <h2 className="post-layout-comments-title">{t('common.comments')}</h2>
      <div className="post-layout-scroll" data-scroll-root>
        {near ? <CommentList key={video.id} load={tiktokComments(video.id)} network="tiktok" paced /> : null}
      </div>
    </aside>
  </article>
)

// Below TikTok's home: a message that invites to scroll, then what TikTok shows to discover
// (its «Explorar», a new batch each time), one video per screen; each scroll moves exactly one.
// `hint`: the message that invites to scroll (on the home, under its search).
export const TikTokDiscover = ({ hint = true }: { hint?: boolean }) => {
  const [videos, setVideos] = useState<TikTokVideo[]>([])
  const [current, setCurrent] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const loading = useRef(false)
  const batch = useRef(0)
  const feed = useRef<HTMLDivElement>(null)

  const loadMore = async () => {
    if (loading.current) return
    loading.current = true
    setError(null)
    try {
      batch.current += 1
      const data = await apiGet<TikTokExplore>(tiktokApi.explore(120, batch.current))
      setVideos((known) => [...known, ...data.videos.filter((video) => !known.some((other) => other.id === video.id))])
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      loading.current = false
    }
  }

  useEffect(() => {
    void loadMore()
  }, [])

  // Which video fills the feed now (more than half of it).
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
  }, [videos.length])

  useEffect(() => {
    if (videos.length && current >= videos.length - AHEAD) void loadMore()
  }, [current, videos.length])

  // One gesture, one video: the wheel (a mouse notch or a trackpad swipe) and the keys go to the
  // next or previous one, whatever their size. Over the comments, the wheel scrolls them; up from
  // the first video, the page.
  useEffect(() => {
    const root = feed.current
    if (!root) return
    // The gesture being handled: it ends when the wheel stops for a moment.
    let gestureEnd = 0
    const go = (step: number) => {
      const slots = root.querySelectorAll<HTMLElement>('[data-index]')
      const now = Math.round(root.scrollTop / root.clientHeight)
      const next = Math.max(0, Math.min(slots.length - 1, now + step))
      if (next === now) return false
      root.scrollTo({ top: next * root.clientHeight, behavior: 'smooth' })
      return true
    }
    const onWheel = (event: WheelEvent) => {
      if (event.target instanceof Element && event.target.closest('.post-layout-scroll')) return
      if (Math.abs(event.deltaY) < 4) return
      const step = event.deltaY > 0 ? 1 : -1
      if (step < 0 && root.scrollTop <= 0) return
      event.preventDefault()
      // A trackpad (or a fast wheel) sends many events per swipe: one video for all of them.
      const now = Date.now()
      const inGesture = now < gestureEnd
      gestureEnd = now + 250
      if (inGesture) return
      gestureEnd = now + 600
      // Not yet in place (coming down the page): the first gesture only brings it under the bar.
      const rect = root.getBoundingClientRect()
      if (step > 0 && rect.top > 70 && rect.bottom > innerHeight + 2) {
        window.scrollBy({ top: rect.top - 64, behavior: 'smooth' })
        return
      }
      go(step)
    }
    const onKey = (event: KeyboardEvent) => {
      if (!root.contains(document.activeElement) && document.activeElement !== document.body) return
      const rect = root.getBoundingClientRect()
      if (rect.top > 100 || rect.bottom < innerHeight - 100) return
      const step = ['ArrowDown', 'PageDown', ' '].includes(event.key) ? 1 : ['ArrowUp', 'PageUp'].includes(event.key) ? -1 : 0
      if (!step || (step < 0 && root.scrollTop <= 0)) return
      event.preventDefault()
      go(step)
    }
    root.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('keydown', onKey)
    return () => {
      root.removeEventListener('wheel', onWheel)
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  return (
    <section className={hint ? 'tt-discover' : 'tt-discover alone'} aria-label={t('tiktok.discoverLabel')}>
      {hint && (
        <button type="button" className="tt-discover-hint" onClick={() => feed.current?.scrollIntoView({ behavior: 'smooth' })}>
          <span>{t('tiktok.swipe')}</span>
          <Icon name="chevron" size={22} />
        </button>
      )}
      <div ref={feed} className="tt-feed">
        {videos.map((video, index) => (
          <div key={video.id} data-index={index} className="tt-feed-slot">
            <FeedVideo video={video} near={Math.abs(index - current) <= 1} />
          </div>
        ))}
        {!videos.length && !error && <p className="muted tt-feed-note">{t('tiktok.loadingVideos')}</p>}
        {error && (
          <div className="tt-feed-note">
            <p className="error-text">{t('comments.failed', { error })}</p>
            <button type="button" className="primary-button" onClick={() => void loadMore()}>
              {t('common.retry')}
            </button>
          </div>
        )}
      </div>
    </section>
  )
}

// «Explorar»: only the videos, one per screen, from the top.
export const TikTokDiscoverPage = () => <TikTokDiscover hint={false} />
