import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { TelegramPost } from '@social-apis/telegram/api-types'
import { Avatar } from '../../components/Avatar'
import { Icon } from '../../components/Icons'
import { MediaGallery } from '../../components/MediaGallery'
import { RichText } from '../../components/RichText'
import { formatCount, formatDate, formatFullCount, formatRelative } from '../../lib/format'
import { telegramMedia } from './feed'
import { resolveTelegramLink, TELEGRAM_LINKS } from './links'
import { useOpenOnClick } from '../../lib/openOnClick'
import { FeedPost } from '../../components/library/FeedPost'
import { telegramEntry } from './feed'

// A link of a post: inside the app when it's a Telegram channel or post, else outside.
const AnyLink = ({ href, className, children }: { href: string; className?: string; children: ReactNode }) => {
  const inside = resolveTelegramLink(href)
  return inside ? (
    <Link to={inside} className={className}>
      {children}
    </Link>
  ) : (
    <a href={href} className={className} target="_blank" rel="noreferrer noopener">
      {children}
    </a>
  )
}

const Reactions = ({ post }: { post: TelegramPost }) =>
  post.reactions.length ? (
    <span className="tg-reactions">
      {post.reactions.map((reaction, index) => (
        <span key={index} className="tg-reaction" title={reaction.paid ? 'Estrellas de Telegram' : undefined}>
          {reaction.paid ? '⭐' : (reaction.emoji ?? '✨')} {reaction.count != null ? formatCount(reaction.count) : ''}
        </span>
      ))}
    </span>
  ) : null

const Poll = ({ poll }: { poll: NonNullable<TelegramPost['poll']> }) => (
  <div className="tg-poll">
    <strong>{poll.question}</strong>
    {poll.type && <small className="muted">{poll.type}</small>}
    {poll.options.map((option, index) => (
      <div key={index} className="tg-poll-option">
        <span className="tg-poll-bar" style={{ width: `${option.percent ?? 0}%` }} />
        <span>{option.text}</span>
        <span className="muted">{option.percent ?? 0}%</span>
      </div>
    ))}
    {poll.voters != null && <small className="muted">{formatCount(poll.voters)} votos</small>}
  </div>
)

// Everything a post brings besides its text: files, voice, sticker, place, poll, link card.
const Attachments = ({ post }: { post: TelegramPost }) => (
  <>
    {post.document && (
      <a className="tg-file" href={post.url} target="_blank" rel="noreferrer noopener">
        <span className="tg-file-icon">{post.document.kind === 'audio' ? '🎵' : '📄'}</span>
        <span>
          <strong>{post.document.title ?? 'Archivo'}</strong>
          {post.document.extra && <small className="muted">{post.document.extra}</small>}
        </span>
      </a>
    )}
    {post.voice?.url && <audio className="tg-voice" controls preload="none" src={post.voice.url} />}
    {post.sticker?.image_url && <img className="tg-sticker" src={post.sticker.image_url} alt="Sticker" loading="lazy" />}
    {post.location?.url && (
      <a className="tg-file" href={post.location.url} target="_blank" rel="noreferrer noopener">
        <span className="tg-file-icon">📍</span>
        <strong>Ubicación</strong>
      </a>
    )}
    {post.poll && <Poll poll={post.poll} />}
    {post.link_preview?.url && (
      <AnyLink href={post.link_preview.url} className="link-card">
        {post.link_preview.image_url && <img src={post.link_preview.image_url} alt="" loading="lazy" />}
        <span>
          <small>{post.link_preview.site ?? new URL(post.link_preview.url).hostname.replace(/^www\./, '')}</small>
          {post.link_preview.title && <strong>{post.link_preview.title}</strong>}
          {post.link_preview.description && <span className="muted">{post.link_preview.description}</span>}
        </span>
      </AnyLink>
    )}
    {post.incomplete && <p className="hint-inline muted">Telegram solo enseña este mensaje en su app.</p>}
  </>
)

// A channel post. `comments`: link to its page (where the comments are).
export const PostCard = ({ post, comments = true }: { post: TelegramPost; comments?: boolean }) => {
  const path = `/telegram/@${post.channel}/${post.id}`
  // The hook before the early return (hooks always run in the same order).
  const opens = useOpenOnClick(path)
  if (post.is_service)
    return (
      <p className="tg-service muted">
        {post.text || 'Aviso del canal'} · {post.created_at && formatRelative(post.created_at)}
      </p>
    )
  return (
    <article className={`post-card ${opens.className}`} onClick={opens.onClick} onAuxClick={opens.onAuxClick}>
      {post.forwarded_from && (
        <p className="post-note">
          Reenviado
          {post.forwarded_from.name &&
            (post.forwarded_from.username ? (
              <>
                {' '}
                de <Link to={`/telegram/@${post.forwarded_from.username}`}>{post.forwarded_from.name}</Link>
              </>
            ) : (
              ` de ${post.forwarded_from.name}`
            ))}
          {post.forwarded_from.author && ` (${post.forwarded_from.author})`}
        </p>
      )}
      <div className="post-row">
        <div className="post-rail">
          <Link to={`/telegram/@${post.channel}`} aria-label={post.author.name}>
            <Avatar src={post.author.photo_url} name={post.channel} size={38} />
          </Link>
        </div>
        <div className="post-main">
          <header className="post-header">
            <Link to={`/telegram/@${post.channel}`} className="post-author">
              <strong>{post.author.name}</strong>
              {post.signature && post.signature !== post.author.name && <span className="muted">{post.signature}</span>}
            </Link>
            {post.created_at && (
              <Link to={path} className="post-time" title={formatDate(post.created_at)}>
                {formatRelative(post.created_at)}
                {post.edited && ' · editado'}
              </Link>
            )}
            <a className="post-external" href={post.url} target="_blank" rel="noreferrer noopener" title="Abrir en Telegram">
              <Icon name="external" size={15} label="Abrir en Telegram" />
            </a>
          </header>
          {post.reply_to && (
            <Link to={post.reply_to.id ? `/telegram/@${post.channel}/${post.reply_to.id}` : path} className="quoted-post tg-reply">
              <small>
                <strong>{post.reply_to.author ?? 'Respuesta'}</strong>
              </small>
              {post.reply_to.text && <span className="muted">{post.reply_to.text}</span>}
            </Link>
          )}
          {post.text && <RichText text={post.text} links={TELEGRAM_LINKS} />}
          {post.links.length > 0 && (
            <p className="tg-links">
              {post.links.map((link, index) => (
                <AnyLink key={index} href={link.url} className="chip">
                  <Icon name="link" size={12} /> {link.text}
                </AnyLink>
              ))}
            </p>
          )}
          <MediaGallery
            media={telegramMedia(post)}
            name={`telegram-${post.channel}-${post.id}`}
            aside={<FeedPost entry={telegramEntry(post)} aside />}
          />
          <Attachments post={post} />
          <footer className="post-metrics">
            <Reactions post={post} />
            {post.views != null && (
              <span className="metric muted" title={`${formatFullCount(post.views)} visualizaciones`}>
                {formatCount(post.views)} vistas
              </span>
            )}
            {comments && (
              <Link to={path} className="metric">
                <Icon name="reply" size={15} /> Comentarios
              </Link>
            )}
          </footer>
        </div>
      </div>
    </article>
  )
}

// Posts newest first, as in the app's other lists.
export const PostList = ({ posts, empty = 'No hay mensajes.' }: { posts: TelegramPost[]; empty?: string }) =>
  posts.length ? (
    <div className="post-list">
      {[...posts].reverse().map((post) => (
        <PostCard key={`${post.channel}/${post.id}`} post={post} />
      ))}
    </div>
  ) : (
    <p className="empty">{empty}</p>
  )
