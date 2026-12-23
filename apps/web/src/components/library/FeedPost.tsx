import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { FeedComment, FeedDetail, FeedEntry } from '../../lib/feed'
import { formatCount, formatFullCount, formatRelative } from '../../lib/format'
import { networkById } from '../../networks'
import { Avatar, VerifiedBadge } from '../Avatar'
import { Icon } from '../Icons'
import { MediaGallery, type GalleryItem } from '../MediaGallery'
import { NetworkMark } from '../NetworkMark'
import { RichText, type TextLinks } from '../RichText'
import { useOpenOnClick } from '../../lib/openOnClick'

// Where @mentions, #tags and links in a post's text go: its network says (every entry
// comes from a registered network).
const textLinksOf = (network: string): TextLinks => networkById(network)!.textLinks

type Load<T> = { status: 'idle' } | { status: 'loading' } | { status: 'error'; message: string } | { status: 'done'; data: T }

// Runs `load` once the element is near the screen (what has to be fetched first).
const useWhenVisible = (load: ((signal: AbortSignal) => Promise<FeedDetail>) | undefined) => {
  const ref = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<Load<FeedDetail>>({ status: 'idle' })
  useEffect(() => {
    const node = ref.current
    if (!load || !node) return
    const controller = new AbortController()
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        observer.disconnect()
        setState({ status: 'loading' })
        load(controller.signal)
          .then((data) => setState({ status: 'done', data }))
          .catch((error: unknown) => {
            if (!controller.signal.aborted) setState({ status: 'error', message: String(error) })
          })
      },
      { rootMargin: '600px' },
    )
    observer.observe(node)
    return () => {
      observer.disconnect()
      controller.abort()
    }
  }, [load])
  return [ref, state] as const
}

const Comments = ({ load, network }: { load: (signal: AbortSignal) => Promise<FeedComment[]>; network: string }) => {
  const [state, setState] = useState<Load<FeedComment[]>>({ status: 'loading' })
  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
      .then((data) => setState({ status: 'done', data }))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setState({ status: 'error', message: error instanceof Error ? error.message : String(error) })
      })
    return () => controller.abort()
  }, [load])

  if (state.status === 'loading' || state.status === 'idle')
    return (
      <p className="muted feed-comments-note">
        Cargando comentarios{networkById(network)?.commentsNote ? ` (${networkById(network)!.commentsNote})` : ''}…
      </p>
    )
  if (state.status === 'error') return <p className="error-text feed-comments-note">No se pudieron cargar: {state.message}</p>
  if (!state.data.length) return <p className="muted feed-comments-note">No hay comentarios visibles.</p>

  return (
    <ul className="feed-comments">
      {state.data.map((comment) => (
        <li key={comment.id} className="feed-comment">
          <AccountLink path={profilePath(network, comment.author.handle)}>
            <Avatar src={comment.author.avatar} name={comment.author.name} size={30} />
          </AccountLink>
          <div>
            <p className="feed-comment-head">
              <AccountLink path={profilePath(network, comment.author.handle)}>
                <strong>{comment.author.name}</strong>
              </AccountLink>
              {comment.author.verified && <VerifiedBadge />}
              {comment.created_at && <span className="muted">· {formatRelative(comment.created_at)}</span>}
            </p>
            <RichText text={comment.text} links={textLinksOf(network)} />
            {comment.likes != null && comment.likes > 0 && (
              <small className="muted feed-comment-likes">
                <Icon name="heart" size={12} /> {formatCount(comment.likes)}
              </small>
            )}
          </div>
        </li>
      ))}
    </ul>
  )
}

// Where an account of that network opens (its profile, as @mentions do).
const profilePath = (network: string, handle: string | null) => (handle ? textLinksOf(network).mention(handle) : null)

// The avatar or name of an account, opening its profile when there is one.
const AccountLink = ({ path, children, className }: { path: string | null; children: ReactNode; className?: string }) =>
  path ? (
    <Link to={path} className={className ? `account-link ${className}` : 'account-link'}>
      {children}
    </Link>
  ) : (
    <span className={className}>{children}</span>
  )

// A post of any network, as a social network shows it: whole text and media; its comments
// only when asked for.
export const FeedPost = ({ entry: given }: { entry: FeedEntry }) => {
  const network = networkById(given.network)
  const [open, setOpen] = useState(false)
  const [mediaRef, loaded] = useWhenVisible(given.loadDetail)
  // What the post itself added (only what it knows: an empty list or null keeps what there was).
  const detail = loaded.status === 'done' ? loaded.data : {}
  const entry: FeedEntry = {
    ...given,
    likes: given.likes ?? detail.likes ?? null,
    replies: given.replies ?? detail.replies ?? null,
    views: given.views ?? detail.views ?? null,
    created_at: given.created_at ?? detail.created_at ?? null,
  }
  const media: GalleryItem[] | null = given.media.length ? given.media : detail.media?.length ? detail.media : null
  const authorPath = profilePath(entry.network, entry.author.handle)
  const opens = useOpenOnClick(entry.path)

  return (
    <article className={`feed-post ${opens.className}`} onClick={opens.onClick} onAuxClick={opens.onAuxClick}>
      <header className="feed-post-head">
        <AccountLink path={authorPath}>
          <Avatar src={entry.author.avatar} name={entry.author.name} size={42} />
        </AccountLink>
        <div className="feed-post-who">
          <AccountLink path={authorPath} className="feed-post-name">
            <strong>{entry.author.name}</strong>
            {entry.author.verified && <VerifiedBadge />}
          </AccountLink>
          <span className="muted">
            {entry.author.handle && entry.author.handle !== entry.author.name ? `@${entry.author.handle} · ` : ''}
            {entry.created_at ? formatRelative(entry.created_at) : ''}
          </span>
        </div>
        {network && (
          <Link to={entry.path} className="feed-post-open" title={`Abrir en ${network.name}`}>
            <NetworkMark network={network} size={22} />
          </Link>
        )}
      </header>

      {entry.text && <RichText text={entry.text} links={textLinksOf(entry.network)} />}

      <div ref={mediaRef} className="feed-post-media">
        {media ? (
          <MediaGallery media={media} name={`${entry.network}-${entry.author.handle ?? 'post'}-${entry.id}`} />
        ) : (
          entry.cover && (
            <Link to={entry.path} className="feed-post-cover">
              <img src={entry.cover} alt="" loading="lazy" referrerPolicy="no-referrer" />
            </Link>
          )
        )}
      </div>

      <footer className="feed-post-actions">
        {entry.likes != null && (
          <span title="Me gusta">
            <Icon name="heart" size={18} /> {formatCount(entry.likes)}
          </span>
        )}
        {entry.loadComments ? (
          <button
            type="button"
            className={open ? 'feed-action active' : 'feed-action'}
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            title={open ? 'Ocultar comentarios' : 'Ver comentarios'}
          >
            <Icon name="reply" size={18} /> {entry.replies != null ? formatCount(entry.replies) : 'Comentarios'}
          </button>
        ) : (
          entry.replies != null && (
            <span title="Comentarios">
              <Icon name="reply" size={18} /> {formatCount(entry.replies)}
            </span>
          )
        )}
        {entry.extra
          ?.filter((count) => count.value)
          .map((count) => (
            <span key={count.label} title={`${formatFullCount(count.value!)} ${count.label}`}>
              <Icon name={count.icon} size={18} /> {formatCount(count.value!)}
            </span>
          ))}
        {entry.views != null && <span className="muted">{formatCount(entry.views)} vistas</span>}
      </footer>

      {open && entry.loadComments && <Comments load={entry.loadComments} network={entry.network} />}
    </article>
  )
}
