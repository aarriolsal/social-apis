import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import type { FeedEntry } from '../../lib/feed'
import { formatRelative } from '../../lib/format'
import { Avatar, VerifiedBadge } from '../Avatar'
import { Icon } from '../Icons'

// A page a post shares: its main picture, with the page's title over its bottom-left corner
// as a tag (without a picture, the title and site alone).
export const LinkPreview = ({ link }: { link: NonNullable<FeedEntry['link']> }) => {
  const title = link.title ?? link.domain ?? new URL(link.url).hostname
  return (
    <a
      href={link.url}
      target="_blank"
      rel="noreferrer noopener"
      className={link.image ? 'link-preview' : 'link-preview no-image'}
      title={link.url}
    >
      {link.image && <img src={link.image} alt="" loading="lazy" referrerPolicy="no-referrer" />}
      <span className="link-preview-tag">
        <Icon name="external" size={12} /> {title}
      </span>
    </a>
  )
}

// Another post shown inside this one (what it quotes, or what it answers): a compact copy
// that opens it.
export const EmbeddedPost = ({ entry }: { entry: FeedEntry }) => {
  const picture = entry.media[0]?.thumbnail_url ?? entry.media[0]?.url ?? entry.cover
  return (
    <Link to={entry.path} className="embedded-post">
      <span className="embedded-post-head">
        <Avatar src={entry.author.avatar} name={entry.author.name} size={20} />
        <strong>{entry.author.name}</strong>
        {entry.author.verified && <VerifiedBadge />}
        <span className="muted">
          {entry.author.handle ? `@${entry.author.handle}` : ''}
          {entry.created_at ? ` · ${formatRelative(entry.created_at)}` : ''}
        </span>
      </span>
      {entry.text && <span className="embedded-post-text">{entry.text}</span>}
      {picture && <img className="embedded-post-media" src={picture} alt="" loading="lazy" referrerPolicy="no-referrer" />}
    </Link>
  )
}

// The post this one answers, loaded once it comes near the screen.
export const ReplyParent = ({ replyTo }: { replyTo: NonNullable<FeedEntry['replyTo']> }) => {
  const ref = useRef<HTMLDivElement>(null)
  const [parent, setParent] = useState<FeedEntry | null | 'failed'>(null)
  useEffect(() => {
    const node = ref.current
    if (!node) return
    const controller = new AbortController()
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        observer.disconnect()
        replyTo
          .load(controller.signal)
          .then((found) => setParent(found ?? 'failed'))
          .catch(() => !controller.signal.aborted && setParent('failed'))
      },
      { rootMargin: '400px' },
    )
    observer.observe(node)
    return () => {
      observer.disconnect()
      controller.abort()
    }
  }, [replyTo])

  return (
    <div ref={ref} className="reply-parent">
      <span className="muted reply-parent-label">
        <Icon name="reply" size={14} /> En respuesta a {replyTo.handle ? `@${replyTo.handle}` : 'otro post'}
      </span>
      {parent && parent !== 'failed' && <EmbeddedPost entry={parent} />}
    </div>
  )
}
