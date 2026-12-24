import { Link, useParams } from 'react-router'
import { useMemo } from 'react'
import type {
  InstagramComment,
  InstagramPost,
  InstagramPostComments,
  InstagramProfile,
  InstagramRelatedReels,
  InstagramUserRef,
} from '@social-apis/instagram/api-types'
import { LoadMore } from '../../components/LoadMore'
import { PostLayout } from '../../components/PostLayout'
import { useMorePages } from '../../lib/morePages'
import { Avatar, VerifiedBadge } from '../../components/Avatar'
import { Icon } from '../../components/Icons'
import { JsonLinks } from '../../components/JsonLinks'
import { MediaGallery } from '../../components/MediaGallery'
import { MediaGrid } from './MediaGrid'
import { RichText } from '../../components/RichText'
import { Async } from '../../components/States'
import { useApi } from '../../lib/api'
import { instagramApi } from './api'
import { formatCount, formatDate, formatFullCount, formatRelative } from '../../lib/format'
import { useRecordVisit } from '../../lib/library'
import { PagedMediaGrid } from './PagedMediaGrid'
import { INSTAGRAM_LINKS, NETWORK, toGridItem } from './shared'

// The comments the post page brings, then the rest page by page as scrolling reaches the end.
// Instagram's total also counts replies, which it doesn't list here.
const PostComments = ({ post }: { post: InstagramPost }) => {
  const first = useMemo(() => ({ comments: [] as InstagramComment[], next_cursor: post.comments_cursor }), [post])
  const more = useMorePages(
    first,
    (cursor) => instagramApi.comments(post.code, cursor),
    (page: InstagramPostComments) => page.comments,
  )
  const seen = new Set<string>()
  const comments = [...post.comment_list, ...more.items].filter((comment) => !seen.has(comment.id) && seen.add(comment.id))
  if (!comments.length) return <p className="empty">Sin comentarios.</p>
  return (
    <>
      <ul className="comments">
        {comments.map((comment) => (
          <Comment key={comment.id} comment={comment} />
        ))}
      </ul>
      <LoadMore
        hasMore={more.hasMore}
        loading={more.loading}
        error={more.error}
        onLoad={() => void more.loadMore()}
        onlyAfterScroll
        label="Cargando más comentarios…"
      />
    </>
  )
}

const Comment = ({ comment }: { comment: InstagramComment }) => (
  <li className="comment">
    {comment.author ? (
      <Link to={`/instagram/@${comment.author.username}`} aria-label={comment.author.username}>
        <Avatar src={comment.author.profile_pic_url} name={comment.author.username} size={32} />
      </Link>
    ) : (
      <Avatar src={null} name="?" size={32} />
    )}
    <div>
      <p className="comment-head">
        {comment.author && (
          <Link to={`/instagram/@${comment.author.username}`}>
            <strong>{comment.author.username}</strong>
          </Link>
        )}
        {comment.author?.is_verified && <VerifiedBadge />}
        {comment.created_at && <span className="muted">{formatRelative(comment.created_at)}</span>}
      </p>
      {comment.text && <RichText text={comment.text} links={INSTAGRAM_LINKS} />}
      {comment.gif_url && <img className="comment-gif" src={comment.gif_url} alt="GIF" loading="lazy" />}
      {(comment.likes > 0 || comment.replies > 0) && (
        <p className="muted comment-meta">
          {comment.likes > 0 && `${formatCount(comment.likes)} me gusta`}
          {comment.likes > 0 && comment.replies > 0 && ' · '}
          {comment.replies > 0 && `${comment.replies} respuestas`}
        </p>
      )}
    </div>
  </li>
)

// Coauthors or tagged people, as chips that open their profiles.
const PeopleChips = ({ label, people }: { label: string; people: InstagramUserRef[] }) =>
  people.length ? (
    <div className="people-chips">
      <span className="muted">{label}</span>
      <ul className="chips">
        {people.map((person) => (
          <li key={person.username}>
            <Link to={`/instagram/@${person.username}`} className="chip chip-person" title={person.full_name ?? undefined}>
              <Avatar src={person.profile_pic_url} name={person.username} size={20} />
              {person.username}
              {person.is_verified && <VerifiedBadge />}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  ) : null

// The reels Instagram's reel viewer plays after this one (same author first).
const RelatedReels = ({ code }: { code: string }) => {
  const related = useApi<InstagramRelatedReels>(instagramApi.related(code))
  return (
    <>
      <h2 className="section-title">Más reels</h2>
      <Async state={related} rows={1}>
        {(data) => (
          <PagedMediaGrid
            key={code}
            initial={data.reels}
            cursor={data.next_cursor}
            pathFor={(cursor) => instagramApi.related(code, cursor)}
            empty="Instagram no sugiere más reels."
          />
        )}
      </Async>
    </>
  )
}

// More of its author: their whole grid, page after page (but this post); until the profile
// comes, the few the post brings.
const AuthorPosts = ({ post, username }: { post: InstagramPost; username: string }) => {
  const profile = useApi<InstagramProfile>(instagramApi.user(username))
  if (profile.status !== 'success') return post.author_posts.length ? <MediaGrid items={post.author_posts.map(toGridItem)} /> : null
  return (
    <PagedMediaGrid
      key={username}
      initial={profile.data.posts}
      cursor={profile.data.posts_cursor}
      pathFor={(cursor) => instagramApi.userPosts(username, cursor)}
      show={(item) => item.code !== post.code}
      empty={`@${username} no tiene más publicaciones.`}
    />
  )
}

const PostView = ({ post }: { post: InstagramPost }) => (
  <PostLayout
    post={
      <article className="ig-post">
        <header className="post-header">
          {post.author && (
            <Link to={`/instagram/@${post.author.username}`} className="post-author">
              <Avatar src={post.author.profile_pic_url} name={post.author.username} size={40} />
              <strong>{post.author.username}</strong>
              {post.author.is_verified && <VerifiedBadge />}
            </Link>
          )}
          {post.created_at && (
            <time className="muted" dateTime={post.created_at} title={formatDate(post.created_at)}>
              {formatRelative(post.created_at)}
            </time>
          )}
          <a href={post.url} target="_blank" rel="noreferrer noopener" className="icon-button" aria-label="Ver en Instagram">
            <Icon name="external" size={16} />
          </a>
        </header>
        {post.location && (
          <p className="muted">
            📍 <Link to={`/instagram/locations/${post.location.id}`}>{post.location.name}</Link>
          </p>
        )}
        <MediaGallery media={post.media} />
        <p className="post-metrics">
          {post.likes != null && (
            <span title={formatFullCount(post.likes)}>
              <Icon name="heart" size={16} /> {formatCount(post.likes)}
            </span>
          )}
          {post.comments != null && (
            <span title={formatFullCount(post.comments)}>
              <Icon name="reply" size={16} /> {formatCount(post.comments)}
            </span>
          )}
          {post.plays != null && <span>▶ {formatCount(post.plays)}</span>}
          {post.audio && (
            <span className="muted">
              ♫ {post.audio.title}
              {post.audio.artist && ` · ${post.audio.artist}`}
            </span>
          )}
        </p>
        {post.caption && <RichText text={post.caption} links={INSTAGRAM_LINKS} />}
        {post.topics.length > 0 && (
          <ul className="chips" aria-label="Temas">
            {post.topics.map((topic) => (
              <li key={topic.id}>
                <Link to={`/instagram/popular/${encodeURIComponent(topic.id)}`} className="chip">
                  {topic.name}
                </Link>
              </li>
            ))}
          </ul>
        )}
        <PeopleChips label="Con" people={post.coauthors} />
        <PeopleChips label="Etiquetados" people={post.tagged} />
      </article>
    }
    comments={<PostComments post={post} />}
    moreTitle={post.author ? `Más de @${post.author.username}` : undefined}
    more={
      <>
        {post.author && <AuthorPosts post={post} username={post.author.username} />}
        {post.is_reel && <RelatedReels code={post.code} />}
      </>
    }
  />
)

export const InstagramPostPage = () => {
  const { code = '' } = useParams()
  const post = useApi<InstagramPost>(instagramApi.post(code))
  useRecordVisit(
    NETWORK,
    post.status === 'success'
      ? {
          kind: 'post',
          key: post.data.code,
          label: post.data.author ? `@${post.data.author.username}` : post.data.code,
          sublabel: post.data.caption ? post.data.caption.slice(0, 90) : undefined,
          image: post.data.author?.profile_pic_url,
          path: `/instagram/p/${post.data.code}`,
        }
      : null,
  )

  return (
    <>
      <Async
        state={post}
        rows={2}
        notFound={
          <div className="error-state" role="status">
            <strong>No encontrado</strong>
            <span>Instagram no tiene un post público con el código {code}: puede que se haya borrado o sea privado.</span>
          </div>
        }
      >
        {(data) => <PostView post={data} />}
      </Async>
      <JsonLinks paths={[instagramApi.post(code)]} />
    </>
  )
}
