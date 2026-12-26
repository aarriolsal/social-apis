import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router'
import { Avatar } from '../../components/Avatar'
import { Icon } from '../../components/Icons'
import { formatCount, formatDate, formatDay, formatFullCount, formatRelative } from '../../lib/format'
import type { Story } from './stories'
import { t } from '../../lib/i18n'

// How long a photo story stays before the next one, as on TikTok.
const PHOTO_MS = 5000

const Stat = ({ icon, value, label }: { icon: 'play' | 'heart' | 'reply' | 'share'; value: number | null; label: string }) =>
  value == null ? null : (
    <span title={`${formatFullCount(value)} ${label}`}>
      <Icon name={icon} size={16} /> {formatCount(value)}
    </span>
  )

// Stories one after another over the page, as TikTok shows them: bars on top for each one,
// a tap on the left or right half (or the arrow keys) to go back or on, and their counts on
// the picture itself. A video goes on to the next one when it ends; a photo after 5 seconds.
export const StoryViewer = ({ stories, start = 0, onClose }: { stories: Story[]; start?: number; onClose: () => void }) => {
  const [index, setIndex] = useState(start)
  const [progress, setProgress] = useState(0)
  const [paused, setPaused] = useState(false)
  const [muted, setMuted] = useState(false)
  const closeButton = useRef<HTMLButtonElement>(null)
  const story = stories[index]

  const go = (step: number) => {
    const next = index + step
    if (next >= stories.length) return onClose()
    setIndex(Math.max(next, 0))
    setProgress(0)
    setPaused(false)
  }
  // Read by the key handler, which is set up once.
  const goRef = useRef(go)
  useEffect(() => {
    goRef.current = go
  })

  const videoRef = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    if (paused) video.pause()
    else if (video.paused && !video.ended)
      // Browsers may not let it start with sound: then it starts silent (the button turns it on).
      video.play().catch(() => {
        video.muted = true
        setMuted(true)
        void video.play().catch(() => {})
      })
  }, [paused, index])

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeButton.current?.focus()
    for (const video of document.querySelectorAll('video')) video.pause()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
      else if (event.key === 'ArrowRight') goRef.current(1)
      else if (event.key === 'ArrowLeft') goRef.current(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      previous?.focus?.()
    }
  }, [onClose])

  if (!story) return null

  return createPortal(
    <div
      className="story-viewer"
      // A click on the dark around the story (not on it or the arrows) closes it.
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
      role="dialog"
      aria-modal="true"
      aria-label={t('tiktok.storiesOf', { username: story.author?.username ?? '' })}
    >
      <button
        type="button"
        className="story-arrow previous"
        onClick={() => go(-1)}
        disabled={index === 0}
        aria-label={t('tiktok.previousStory')}
      >
        <Icon name="back" size={28} />
      </button>

      <div className="story-frame">
        {story.video ? (
          <video
            key={story.id}
            className="story-media"
            src={story.video}
            poster={story.image ?? undefined}
            autoPlay
            playsInline
            muted={muted}
            ref={videoRef}
            onTimeUpdate={(event) => setProgress(event.currentTarget.currentTime / (event.currentTarget.duration || 1))}
            onEnded={() => go(1)}
            onLoadedData={(event) => {
              const video = event.currentTarget
              if (!paused && video.paused)
                video.play().catch(() => {
                  video.muted = true
                  setMuted(true)
                  void video.play().catch(() => {})
                })
            }}
          />
        ) : story.image ? (
          <img key={story.id} className="story-media" src={story.image} alt={story.text.slice(0, 120)} referrerPolicy="no-referrer" />
        ) : (
          <p className="story-media story-text">{story.text}</p>
        )}

        <div className="story-progress" aria-hidden="true">
          {stories.map((item, position) => (
            <span key={item.id}>
              {position < index ? (
                <i style={{ width: '100%' }} />
              ) : position === index ? (
                story.video ? (
                  <i style={{ width: `${progress * 100}%` }} />
                ) : (
                  // A photo's bar fills by itself; when it's full, the next story.
                  <i
                    key={story.id}
                    className="filling"
                    style={{ animationDuration: `${PHOTO_MS}ms`, animationPlayState: paused ? 'paused' : 'running' }}
                    onAnimationEnd={() => go(1)}
                  />
                )
              ) : null}
            </span>
          ))}
        </div>

        <header className="story-head">
          {story.author && (
            <Link to={`/tiktok/@${story.author.username}`} className="story-author" onClick={onClose}>
              <Avatar src={story.author.avatar} name={story.author.username} size={32} />
              <strong>{story.author.username}</strong>
            </Link>
          )}
          {story.created_at && (
            <time dateTime={story.created_at} title={formatDate(story.created_at)}>
              {formatRelative(story.created_at)}
            </time>
          )}
          <span className="story-head-actions">
            <button type="button" onClick={() => setPaused((value) => !value)} aria-label={paused ? t('tiktok.resume') : t('tiktok.pause')}>
              <Icon name={paused ? 'play' : 'pause'} size={18} />
            </button>
            {story.video && (
              <button type="button" onClick={() => setMuted((value) => !value)} aria-label={muted ? t('player.unmute') : t('player.mute')}>
                <Icon name={muted ? 'mute' : 'volume'} size={18} />
              </button>
            )}
            <button ref={closeButton} type="button" onClick={onClose} aria-label={t('common.close')}>
              <Icon name="close" size={20} />
            </button>
          </span>
        </header>

        {/* The two halves of the picture: back and on (TikTok's taps). */}
        <button type="button" className="story-tap previous" onClick={() => go(-1)} aria-label={t('tiktok.previousStory')} tabIndex={-1} />
        <button type="button" className="story-tap next" onClick={() => go(1)} aria-label={t('tiktok.nextStory')} tabIndex={-1} />

        <footer className="story-info">
          {story.text && <p>{story.text}</p>}
          <p className="story-stats">
            <Stat icon="play" value={story.plays} label={t('counts.plays')} />
            <Stat icon="heart" value={story.likes} label={t('counts.likes')} />
            <Stat icon="reply" value={story.comments} label={t('counts.comments')} />
            <Stat icon="share" value={story.shares} label={t('counts.timesSharedStory')} />
            <Link to={`/tiktok/video/${story.id}`} className="story-open" onClick={onClose}>
              {t('net.open')}
            </Link>
          </p>
        </footer>
      </div>

      <button type="button" className="story-arrow next" onClick={() => go(1)} aria-label={t('tiktok.nextStory')}>
        <Icon name="chevron" size={28} />
      </button>
    </div>,
    document.body,
  )
}

// Every story kept of a profile (today's too), newest first; each opens the viewer there.
export const StoryGrid = ({ stories, onOpen }: { stories: Story[]; onOpen: (index: number) => void }) => {
  const [dayAgo] = useState(() => Date.now() - 86_400_000)
  if (!stories.length) return <p className="empty">{t('tiktok.noStories')}</p>
  return (
    <ul className="entry-grid">
      {stories.map((story, index) => (
        <li key={story.id}>
          <button type="button" className="entry-grid-item" onClick={() => onOpen(index)} title={story.text.slice(0, 200)}>
            {story.image ? (
              <img src={story.image} alt={story.text.slice(0, 120)} loading="lazy" referrerPolicy="no-referrer" />
            ) : (
              <span className="media-grid-placeholder">{story.text.slice(0, 80)}</span>
            )}
            {story.created_at && (
              <span className="entry-grid-badge">
                {Date.parse(story.created_at) > dayAgo ? t('tiktok.today') : formatDay(story.created_at)}
              </span>
            )}
            <span className="entry-grid-info">{story.plays != null && <span>▶ {formatCount(story.plays)}</span>}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}
