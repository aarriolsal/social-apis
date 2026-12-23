import { Link } from 'react-router'
import type { ThreadsListPost, ThreadsPost } from '@social-apis/threads/api-types'
import { formatCount, formatDate, formatFullCount, formatRelative } from '../../lib/format'
import { Avatar, VerifiedBadge } from '../../components/Avatar'
import { Icon, type IconName } from '../../components/Icons'
import { MediaGallery } from '../../components/MediaGallery'
import { RichText } from '../../components/RichText'
import { THREADS_LINKS } from './links'
import { useOpenOnClick } from '../../lib/openOnClick'
import { FeedPost } from '../../components/library/FeedPost'
import { threadsEntry } from './feed'

const Metric = ({ icon, value, label }: { icon: IconName; value: number; label: string }) => (
  <span className="metric" title={`${formatFullCount(value)} ${label}`}>
    <Icon name={icon} size={17} />
    {value > 0 && <span>{formatCount(value)}</span>}
  </span>
)

const PostHeader = ({ post }: { post: ThreadsPost }) => (
  <header className="post-header">
    <Link to={`/threads/@${post.author.username}`} className="post-author">
      <strong>{post.author.username}</strong>
      {post.author.is_verified && <VerifiedBadge />}
    </Link>
    <Link to={`/threads/post/${post.code}`} className="post-time" title={formatDate(post.created_at)}>
      {formatRelative(post.created_at)}
    </Link>
    <a className="post-external" href={post.url} target="_blank" rel="noreferrer noopener" title="Abrir en Threads">
      <Icon name="external" size={15} label="Abrir en Threads" />
    </a>
  </header>
)

const LinkPreview = ({ link }: { link: NonNullable<ThreadsPost['link']> }) => {
  let host = link.url
  try {
    host = new URL(link.url).hostname.replace(/^www\./, '')
  } catch {
    // Keep the raw value when it is not a valid URL.
  }

  return (
    <a className="link-card" href={link.url} target="_blank" rel="noreferrer noopener">
      {link.image_url && <img src={link.image_url} alt="" loading="lazy" referrerPolicy="no-referrer" />}
      <span>
        <small>{host}</small>
        {link.title && <strong>{link.title}</strong>}
      </span>
    </a>
  )
}

// A post with avatar rail. `connected` draws the thread line down to the next post.
const PostBody = ({ post, connected = false }: { post: ThreadsPost; connected?: boolean }) => (
  <div className={connected ? 'post-row connected' : 'post-row'}>
    <div className="post-rail">
      <Link to={`/threads/@${post.author.username}`} aria-label={post.author.username}>
        <Avatar src={post.author.profile_pic_url} name={post.author.username} size={38} />
      </Link>
    </div>
    <div className="post-main">
      <PostHeader post={post} />
      {post.text && <RichText text={post.text} links={THREADS_LINKS} />}
      <MediaGallery media={post.media} name={`threads-${post.code}`} aside={<FeedPost entry={threadsEntry(post)} aside />} />
      {post.link && <LinkPreview link={post.link} />}
      <footer className="post-metrics">
        <Metric icon="heart" value={post.likes} label="me gusta" />
        <Metric icon="reply" value={post.replies} label="respuestas" />
        <Metric icon="repost" value={post.reposts} label="reposts" />
        <Metric icon="quote" value={post.quotes} label="citas" />
        <Metric icon="share" value={post.shares} label="compartidos" />
      </footer>
    </div>
  </div>
)

// One post of a chain: a click on it opens that post.
const ChainItem = ({ post, highlight, connected }: { post: ThreadsPost; highlight: boolean; connected: boolean }) => {
  const opens = useOpenOnClick(`/threads/post/${post.code}`)
  return (
    <div className={`${highlight ? 'highlight' : ''} ${opens.className}`} onClick={opens.onClick} onAuxClick={opens.onAuxClick}>
      <PostBody post={post} connected={connected} />
    </div>
  )
}

// Posts joined by the thread line, as Threads shows a conversation.
export const PostChain = ({ posts, note, highlightId }: { posts: ThreadsPost[]; note?: string; highlightId?: string }) => (
  <article className="post-card">
    {note && <p className="post-note">{note}</p>}
    {posts.map((item, index) => (
      <ChainItem key={item.id} post={item} highlight={item.id === highlightId} connected={index < posts.length - 1} />
    ))}
  </article>
)

export const PostCard = ({ post, note }: { post: ThreadsListPost; note?: string }) => (
  <PostChain
    posts={[...(post.in_reply_to ? [post.in_reply_to] : []), post, ...(post.continuation ?? [])]}
    note={note ?? (post.in_reply_to ? `Respuesta a @${post.in_reply_to.author.username}` : undefined)}
  />
)

export const PostList = ({ posts, empty = 'No hay publicaciones.' }: { posts: ThreadsListPost[]; empty?: string }) => {
  if (!posts.length) return <p className="empty">{empty}</p>
  return (
    <div className="post-list">
      {posts.map((post) => (
        <PostCard key={post.id} post={post} />
      ))}
    </div>
  )
}
