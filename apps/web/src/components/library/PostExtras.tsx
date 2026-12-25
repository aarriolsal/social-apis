import { Fragment, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import type { FeedEntry } from '../../lib/feed'
import { formatCount, formatDate, formatFullCount, formatRelative } from '../../lib/format'
import { useOpenOnClick } from '../../lib/openOnClick'
import { MediaGallery } from '../MediaGallery'
import { RichText } from '../RichText'
import { profilePath, textLinksOf } from './accounts'
import { Avatar, VerifiedBadge } from '../Avatar'
import { Icon } from '../Icons'
import { t } from '../../lib/i18n'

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
    {poll.voters != null && <small className="muted">{t('post.votes', { count: formatFullCount(poll.voters) })}</small>}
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

// How far up a conversation is followed, one post at a time (when the network doesn't give it
// whole).
const MAX_STEPS = 12

// The posts above one, from the one that started the conversation to the one it answers.
const loadChain = async (replyTo: NonNullable<FeedEntry['replyTo']>, signal: AbortSignal) => {
  const chain: FeedEntry[] = []
  let next: FeedEntry['replyTo'] = replyTo
  for (let step = 0; next && step < MAX_STEPS; step++) {
    const found: FeedEntry | FeedEntry[] | null = await next.load(signal)
    if (!found) break
    if (Array.isArray(found)) {
      chain.unshift(...found)
      break
    }
    chain.unshift(found)
    next = found.replyTo
  }
  return chain
}

// The conversation a post answers, from its start, loaded once it comes near the screen. A long
// one shows its first and last posts and how many there are between.
export const ReplyParent = ({ replyTo }: { replyTo: NonNullable<FeedEntry['replyTo']> }) => {
  const ref = useRef<HTMLDivElement>(null)
  const [chain, setChain] = useState<FeedEntry[] | null>(null)
  const [expanded, setExpanded] = useState(false)
  useEffect(() => {
    const node = ref.current
    if (!node) return
    const controller = new AbortController()
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        observer.disconnect()
        loadChain(replyTo, controller.signal)
          .then(setChain)
          .catch(() => !controller.signal.aborted && setChain([]))
      },
      { rootMargin: '400px' },
    )
    observer.observe(node)
    return () => {
      observer.disconnect()
      controller.abort()
    }
  }, [replyTo])

  const hidden = chain && chain.length > 3 && !expanded ? chain.length - 2 : 0
  const shown = chain ? (hidden ? [chain[0], chain[chain.length - 1]] : chain) : []
  return (
    <div ref={ref} className="reply-parent">
      <span className="muted reply-parent-label">
        <Icon name="reply" size={14} /> {t('post.inReplyTo', { handle: replyTo.handle ? `@${replyTo.handle}` : t('post.anotherPost') })}
        {chain && chain.length > 1 && t('post.conversationOf', { count: chain.length })}
      </span>
      {shown.length > 0 && (
        <div className="reply-chain">
          {shown.map((entry, index) => (
            <Fragment key={entry.id}>
              {hidden > 0 && index === 1 && (
                <button type="button" className="reply-chain-more" onClick={() => setExpanded(true)}>
                  {t('post.moreOfConversation', { count: hidden })}
                </button>
              )}
              <EmbeddedPost entry={entry} />
            </Fragment>
          ))}
        </div>
      )}
    </div>
  )
}

// One post of the conversation under another: compact, saying whom it answers when it isn't
// its own author; a click opens it.
const ThreadReply = ({ entry }: { entry: FeedEntry }) => {
  const opens = useOpenOnClick(entry.path)
  const authorPath = profilePath(entry.network, entry.author.handle)
  const answers = entry.replyTo?.handle && entry.replyTo.handle !== entry.author.handle ? entry.replyTo.handle : null
  const answersPath = answers ? profilePath(entry.network, answers) : null
  const name = (
    <>
      <strong>{entry.author.name}</strong>
      {entry.author.verified && <VerifiedBadge />}
    </>
  )
  return (
    <article className={`thread-reply ${opens.className}`} onClick={opens.onClick} onAuxClick={opens.onAuxClick}>
      {authorPath ? (
        <Link to={authorPath} className="thread-reply-avatar" aria-label={entry.author.name}>
          <Avatar src={entry.author.avatar} name={entry.author.name} size={28} />
        </Link>
      ) : (
        <span className="thread-reply-avatar">
          <Avatar src={entry.author.avatar} name={entry.author.name} size={28} />
        </span>
      )}
      <div className="thread-reply-body">
        <p className="thread-reply-head">
          {authorPath ? (
            <Link to={authorPath} className="account-link">
              {name}
            </Link>
          ) : (
            name
          )}
          <span className="muted">
            {entry.author.handle && entry.author.handle !== entry.author.name ? `@${entry.author.handle}` : ''}
            {entry.created_at && (
              <>
                {' · '}
                <time dateTime={entry.created_at} title={formatDate(entry.created_at)}>
                  {formatRelative(entry.created_at)}
                </time>
              </>
            )}
          </span>
        </p>
        {answers && (
          <p className="thread-reply-to muted">
            <Icon name="reply" size={12} /> {t('comments.replyingToLabel')}{' '}
            {answersPath ? <Link to={answersPath}>@{answers}</Link> : `@${answers}`}
          </p>
        )}
        {entry.text && <RichText text={entry.text} links={textLinksOf(entry.network)} />}
        {entry.media.length > 0 && (
          <MediaGallery media={entry.media} name={`${entry.network}-${entry.author.handle ?? 'post'}-${entry.id}`} />
        )}
        {(Boolean(entry.likes) || Boolean(entry.replies)) && (
          <p className="thread-reply-metrics muted">
            {Boolean(entry.likes) && (
              <span title={`${formatFullCount(entry.likes!)} me gusta`}>
                <Icon name="heart" size={13} /> {formatCount(entry.likes!)}
              </span>
            )}
            {Boolean(entry.replies) && (
              <span title={`${formatFullCount(entry.replies!)} respuestas`}>
                <Icon name="reply" size={13} /> {formatCount(entry.replies!)}
              </span>
            )}
          </p>
        )}
      </div>
    </article>
  )
}

// The conversation that goes on under a post, in one level joined by a line: the rest of its
// author's thread, or the replies to it and to each other.
export const ThreadReplies = ({ entry }: { entry: FeedEntry }) => {
  const parts = entry.thread ?? []
  if (!parts.length) return null
  const own = parts.every((part) => part.author.handle === entry.author.handle)
  return (
    <div className="reply-thread">
      <span className="muted reply-thread-label">
        {own ? t('post.threadContinues') : t('post.repliesInConversation', { count: parts.length })}
      </span>
      {parts.map((part) => (
        <ThreadReply key={part.id} entry={part} />
      ))}
    </div>
  )
}
