import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import type { FeedEntry } from '../../lib/feed'
import { formatFullCount, formatRelative } from '../../lib/format'
import { Avatar, VerifiedBadge } from '../Avatar'
import { Icon } from '../Icons'

// A page a post shares: its main picture, with the page's title over its bottom-left corner
// as a tag (without a picture, the title and site alone).
// `link.to`: it opens inside the app (a channel, an article…).
export const LinkPreview = ({ link }: { link: NonNullable<FeedEntry['link']> }) => {
  const title = link.title ?? link.domain ?? new URL(link.url).hostname
  const className = link.image ? 'link-preview' : 'link-preview no-image'
  const content = (
    <>
      {link.image && <img src={link.image} alt="" loading="lazy" referrerPolicy="no-referrer" />}
      <span className="link-preview-tag">
        <Icon name={link.to ? 'link' : 'external'} size={12} /> {title}
      </span>
    </>
  )
  return link.to ? (
    <Link to={link.to} className={className} title={link.title ?? link.url}>
      {content}
    </Link>
  ) : (
    <a href={link.url} target="_blank" rel="noreferrer noopener" className={className} title={link.url}>
      {content}
    </a>
  )
}

// A poll with how much each option got.
export const Poll = ({ poll }: { poll: NonNullable<FeedEntry['poll']> }) => (
  <div className="post-poll">
    <strong>{poll.question}</strong>
    {poll.kind && <small className="muted">{poll.kind}</small>}
    {poll.options.map((option, index) => (
      <div key={index} className="post-poll-option">
        <span className="post-poll-bar" style={{ width: `${option.percent ?? 0}%` }} />
        <span>{option.text}</span>
        <span className="muted">{option.percent != null ? `${option.percent}%` : ''}</span>
      </div>
    ))}
    {poll.voters != null && <small className="muted">{formatFullCount(poll.voters)} votos</small>}
  </div>
)

// What a post carries besides its text and media: files, voice notes, places, buttons.
export const Attachments = ({ entry }: { entry: FeedEntry }) => (
  <>
    {entry.attachments?.map((item, index) =>
      item.audio ? (
        <audio key={index} className="post-voice" controls preload="none" src={item.audio} aria-label={item.title} />
      ) : (
        <a key={index} className="post-file" href={item.href} target="_blank" rel="noreferrer noopener">
          <span className="post-file-icon">{item.icon}</span>
          <span>
            <strong>{item.title}</strong>
            {item.detail && <small className="muted">{item.detail}</small>}
          </span>
        </a>
      ),
    )}
    {entry.buttons && entry.buttons.length > 0 && (
      <p className="post-buttons">
        {entry.buttons.map((button, index) => (
          <a key={index} href={button.url} className="chip" target="_blank" rel="noreferrer noopener">
            <Icon name="link" size={12} /> {button.text}
          </a>
        ))}
      </p>
    )}
  </>
)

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
