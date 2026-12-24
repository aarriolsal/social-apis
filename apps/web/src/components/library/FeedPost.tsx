import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { CommentPage, FeedComment, FeedDetail, FeedEntry } from '../../lib/feed'
import { LoadMore } from '../LoadMore'
import { formatCount, formatDate, formatFullCount, formatRelative } from '../../lib/format'
import { networkById } from '../../networks'
import { Avatar, VerifiedBadge } from '../Avatar'
import { Icon } from '../Icons'
import { MediaGallery, type GalleryItem } from '../MediaGallery'
import { NetworkMark } from '../NetworkMark'
import { RichText } from '../RichText'
import { profilePath, textLinksOf } from './accounts'
import { EmbeddedPost, LinkPreview, ReplyParent } from './PostExtras'
import { useOpenOnClick } from '../../lib/openOnClick'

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

const Comments = ({ load, network }: { load: (signal: AbortSignal) => Promise<FeedComment[] | CommentPage>; network: string }) => {
  const [state, setState] = useState<Load<CommentPage>>({ status: 'loading' })
  const [more, setMore] = useState<{ loading: boolean; error: string | null }>({ loading: false, error: null })
  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
      .then((data) => setState({ status: 'done', data: Array.isArray(data) ? { comments: data } : data }))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setState({ status: 'error', message: error instanceof Error ? error.message : String(error) })
      })
    return () => controller.abort()
  }, [load])

  if (state.status === 'loading' || state.status === 'idle') return <p className="muted feed-comments-note">Cargando comentarios…</p>
  if (state.status === 'error') return <p className="error-text feed-comments-note">No se pudieron cargar: {state.message}</p>
  if (!state.data.comments.length) return <p className="muted feed-comments-note">No hay comentarios visibles.</p>

  const { comments, next } = state.data
  const loadMore = async () => {
    if (!next) return
    setMore({ loading: true, error: null })
    try {
      const page = await next(new AbortController().signal)
      const known = new Set(comments.map((comment) => comment.id))
      setState({
        status: 'done',
        data: { comments: [...comments, ...page.comments.filter((comment) => !known.has(comment.id))], next: page.next },
      })
      setMore({ loading: false, error: null })
    } catch (error) {
      setMore({ loading: false, error: error instanceof Error ? error.message : String(error) })
    }
  }

  return (
    <ul className="feed-comments">
      {comments.map((comment) => (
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
            {comment.text && <RichText text={comment.text} links={textLinksOf(network)} />}
            {comment.image && <img className="comment-gif" src={comment.image} alt="GIF" loading="lazy" />}
            {comment.likes != null && comment.likes > 0 && (
              <small className="muted feed-comment-likes">
                <Icon name="heart" size={12} /> {formatCount(comment.likes)}
              </small>
            )}
          </div>
        </li>
      ))}
      {next && (
        <li className="feed-comments-more">
          <LoadMore hasMore loading={more.loading} error={more.error} onLoad={() => void loadMore()} />
        </li>
      )}
    </ul>
  )
}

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
// only when asked for. `aside`: beside its photo or video in the viewer (no media, and its
// comments open).
export const FeedPost = ({ entry: given, aside = false }: { entry: FeedEntry; aside?: boolean }) => {
  const network = networkById(given.network)
  const [open, setOpen] = useState(aside)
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
    <article
      className={`feed-post ${opens.className}`}
      // Its network's colour, for the light tint that tells networks apart in a mixed list.
      style={network ? ({ '--post-network': network.color } as CSSProperties) : undefined}
      onClick={opens.onClick}
      onAuxClick={opens.onAuxClick}
    >
      {entry.repostedBy && (
        <p className="feed-post-repost repost-note">
          <Icon name="repost" size={15} />
          <AccountLink path={profilePath(entry.network, entry.repostedBy)}>@{entry.repostedBy}</AccountLink> lo ha reposteado
        </p>
      )}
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
            {entry.created_at && (
              <time dateTime={entry.created_at} title={formatDate(entry.created_at)}>
                {formatRelative(entry.created_at)}
              </time>
            )}
            {entry.isNew && <small className="new-badge">Nuevo</small>}
            {entry.deletedAt && (
              <small className="account-badge danger" title={`Su red ya no la muestra (visto ${formatDate(entry.deletedAt)})`}>
                Eliminada
              </small>
            )}
          </span>
        </div>
        {network && (
          <Link to={entry.path} className="feed-post-open" title={`Abrir en ${network.name}`}>
            <NetworkMark network={network} size={22} />
          </Link>
        )}
      </header>

      {entry.replyTo && !aside && <ReplyParent replyTo={entry.replyTo} />}
      {entry.text && <RichText text={entry.text} links={textLinksOf(entry.network)} />}

      <div ref={mediaRef} className="feed-post-media" hidden={aside}>
        {aside ? null : media ? (
          <MediaGallery
            media={media}
            name={`${entry.network}-${entry.author.handle ?? 'post'}-${entry.id}`}
            aside={<FeedPost entry={entry} aside />}
          />
        ) : entry.cover ? (
          <Link to={entry.path} className="feed-post-cover">
            <img src={entry.cover} alt="" loading="lazy" referrerPolicy="no-referrer" />
          </Link>
        ) : (
          entry.link && <LinkPreview link={entry.link} />
        )}
      </div>
      {entry.quoted && !aside && <EmbeddedPost entry={entry.quoted} />}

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
