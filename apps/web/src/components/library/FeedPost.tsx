import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import type { FeedComment, FeedEntry } from '../../lib/feed'
import { formatCount, formatRelative, resolveXLink } from '../../lib/format'
import { networkById } from '../../networks'
import { Avatar, VerifiedBadge } from '../Avatar'
import { Icon } from '../Icons'
import { MediaGallery, type GalleryItem } from '../MediaGallery'
import { NetworkMark } from '../NetworkMark'
import { RichText, type TextLinks } from '../RichText'

// Where @mentions and #tags in a post's text go, per network.
const TEXT_LINKS: Record<string, TextLinks> = {
  threads: { mention: (user) => `/threads/@${user}`, tag: (tag) => `/threads/tag/${encodeURIComponent(tag)}` },
  instagram: { mention: (user) => `/instagram/@${user}`, tag: (tag) => `/instagram/popular/${encodeURIComponent(tag.toLowerCase())}` },
  x: { mention: (user) => `/x/@${user}`, tag: (tag) => `/x/search?q=${encodeURIComponent(`#${tag}`)}`, url: resolveXLink },
  tiktok: { mention: (user) => `/tiktok/@${user}`, tag: (tag) => `/tiktok/search?q=${encodeURIComponent(`#${tag}`)}` },
}

type Load<T> = { status: 'idle' } | { status: 'loading' } | { status: 'error'; message: string } | { status: 'done'; data: T }

// Runs `load` once the element is near the screen (media that has to be fetched first).
const useWhenVisible = (load: ((signal: AbortSignal) => Promise<GalleryItem[]>) | undefined) => {
  const ref = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<Load<GalleryItem[]>>({ status: 'idle' })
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
        Cargando comentarios{network === 'tiktok' ? ' (TikTok tarda unos segundos)' : ''}…
      </p>
    )
  if (state.status === 'error') return <p className="error-text feed-comments-note">No se pudieron cargar: {state.message}</p>
  if (!state.data.length) return <p className="muted feed-comments-note">No hay comentarios visibles.</p>

  return (
    <ul className="feed-comments">
      {state.data.map((comment) => (
        <li key={comment.id} className="feed-comment">
          <Avatar src={comment.author.avatar} name={comment.author.name} size={30} />
          <div>
            <p className="feed-comment-head">
              <strong>{comment.author.name}</strong>
              {comment.author.verified && <VerifiedBadge />}
              {comment.created_at && <span className="muted">· {formatRelative(comment.created_at)}</span>}
            </p>
            <RichText text={comment.text} links={TEXT_LINKS[network]} />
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

// A post of any network, as a social network shows it: whole text and media; its comments
// only when asked for.
export const FeedPost = ({ entry }: { entry: FeedEntry }) => {
  const network = networkById(entry.network)
  const [open, setOpen] = useState(false)
  const [mediaRef, loaded] = useWhenVisible(entry.loadMedia)
  const media = entry.media.length ? entry.media : loaded.status === 'done' && loaded.data.length ? loaded.data : null

  return (
    <article className="feed-post">
      <header className="feed-post-head">
        <Avatar src={entry.author.avatar} name={entry.author.name} size={42} />
        <div className="feed-post-who">
          <span className="feed-post-name">
            <strong>{entry.author.name}</strong>
            {entry.author.verified && <VerifiedBadge />}
          </span>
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

      {entry.text && <RichText text={entry.text} links={TEXT_LINKS[entry.network]} />}

      <div ref={mediaRef} className="feed-post-media">
        {media ? (
          <MediaGallery media={media} />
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
        {entry.views != null && <span className="muted">{formatCount(entry.views)} vistas</span>}
        <Link to={entry.path} className="feed-post-link">
          Abrir
        </Link>
      </footer>

      {open && entry.loadComments && <Comments load={entry.loadComments} network={entry.network} />}
    </article>
  )
}
