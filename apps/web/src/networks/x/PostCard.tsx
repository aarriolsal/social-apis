import { Link } from 'react-router'
import type { XPost, XPostBody } from '@social-apis/x/api-types'
import { Avatar, VerifiedBadge } from '../../components/Avatar'
import { Icon, type IconName } from '../../components/Icons'
import { MediaGallery } from '../../components/MediaGallery'
import { RichText } from '../../components/RichText'
import { formatCount, formatDate, formatFullCount, formatRelative } from '../../lib/format'
import { ArticleCard } from './Article'
import { postMedia, sharedBroadcast } from './broadcast'
import { X_LINKS } from './shared'
import { useOpenOnClick } from '../../lib/openOnClick'
import { FeedPost } from '../../components/library/FeedPost'
import { LinkPreview, ReplyParent } from '../../components/library/PostExtras'
import { xEntry } from './feed'

const Metric = ({ icon, value, label }: { icon: IconName; value: number; label: string }) => (
  <span className="metric" title={`${formatFullCount(value)} ${label}`}>
    <Icon name={icon} size={17} />
    {value > 0 && <span>{formatCount(value)}</span>}
  </span>
)

const Author = ({ post }: { post: XPostBody }) =>
  post.author ? (
    <Link to={`/x/@${post.author.username}`} className="post-author">
      <strong>{post.author.name}</strong>
      {post.author.is_verified && <VerifiedBadge />}
      <span className="muted">@{post.author.username}</span>
    </Link>
  ) : null

// A quoted post, inside the one that quotes it.
const QuotedPost = ({ post }: { post: XPostBody }) => (
  <div className="quoted-post">
    <header className="post-header">
      {post.author && (
        <Link to={`/x/@${post.author.username}`} aria-label={post.author.username}>
          <Avatar src={post.author.avatar_url} name={post.author.username} size={20} />
        </Link>
      )}
      <Author post={post} />
      {post.created_at && (
        <Link to={`/x/status/${post.id}`} className="post-time" title={formatDate(post.created_at)}>
          {formatRelative(post.created_at)}
        </Link>
      )}
    </header>
    {post.text && <RichText text={post.text} links={X_LINKS} />}
    <MediaGallery media={postMedia(post)} name={`x-${post.id}`} aside={<FeedPost entry={xEntry(post)} aside />} />
  </div>
)

// A post with avatar rail; `connected` draws the line down to the next one (a conversation).
// `article`: whether to show the card of the article it publishes (its page shows it whole).
export const PostBody = ({ post, connected = false, article = true }: { post: XPost; connected?: boolean; article?: boolean }) => (
  <div className={connected ? 'post-row connected' : 'post-row'}>
    <div className="post-rail">
      {post.author && (
        <Link to={`/x/@${post.author.username}`} aria-label={post.author.username}>
          <Avatar src={post.author.avatar_url} name={post.author.username} size={38} />
        </Link>
      )}
    </div>
    <div className="post-main">
      <header className="post-header">
        <Author post={post} />
        {post.created_at && (
          <Link to={`/x/status/${post.id}`} className="post-time" title={formatDate(post.created_at)}>
            {formatRelative(post.created_at)}
          </Link>
        )}
        <a className="post-external" href={post.url} target="_blank" rel="noreferrer noopener" title="Abrir en X">
          <Icon name="external" size={15} label="Abrir en X" />
        </a>
      </header>
      {post.text && <RichText text={post.text} links={X_LINKS} />}
      <MediaGallery media={postMedia(post)} name={`x-${post.id}`} aside={<FeedPost entry={xEntry(post)} aside />} />
      {article && post.article ? (
        <ArticleCard post={post} />
      ) : (
        post.link &&
        !post.article &&
        !post.media.length &&
        !sharedBroadcast(post) && (
          <LinkPreview link={{ url: post.link.url, title: post.link.title, domain: post.link.domain, image: post.link.image_url }} />
        )
      )}
      {post.quoted && <QuotedPost post={post.quoted} />}
      <footer className="post-metrics">
        <Metric icon="reply" value={post.replies} label="respuestas" />
        <Metric icon="repost" value={post.reposts} label="reposts" />
        <Metric icon="heart" value={post.likes} label="me gusta" />
        <Metric icon="quote" value={post.quotes} label="citas" />
        {post.views != null && (
          <span className="metric muted" title={`${formatFullCount(post.views)} visualizaciones`}>
            {formatCount(post.views)} vistas
          </span>
        )}
      </footer>
    </div>
  </div>
)

// The post a listed one answers (a profile's posts, a search…), above it.
const XReplyParent = ({ post }: { post: XPost }) => {
  const replyTo = xEntry(post).replyTo
  return replyTo ? <ReplyParent replyTo={replyTo} /> : null
}

// `context`: the post these are listed under (its replies): not shown again above each one.
export const PostCard = ({ post, note, context }: { post: XPost; note?: string; context?: string }) => {
  const opens = useOpenOnClick(`/x/status/${post.id}`)
  return (
    <article className={`post-card ${opens.className}`} onClick={opens.onClick} onAuxClick={opens.onAuxClick}>
      {note && <p className="post-note">{note}</p>}
      {!note && post.reposted_by && (
        <p className="post-note repost-note">
          <Icon name="repost" size={15} /> <Link to={`/x/@${post.reposted_by}`}>@{post.reposted_by}</Link> lo ha reposteado
        </p>
      )}
      {post.reply_to && post.reply_to.id !== context && <XReplyParent post={post} />}
      <PostBody post={post} />
    </article>
  )
}

export const PostList = ({ posts, empty = 'No hay publicaciones.', context }: { posts: XPost[]; empty?: string; context?: string }) =>
  posts.length ? (
    <div className="post-list">
      {posts.map((post) => (
        <PostCard key={post.id} post={post} context={context} />
      ))}
    </div>
  ) : (
    <p className="empty">{empty}</p>
  )
