import { Link } from 'react-router'
import type { ThreadsPost, ThreadsProfile, ThreadsTag, ThreadsUserThreads } from '@social-apis/threads/api-types'
import { Avatar, VerifiedBadge } from '../../components/Avatar'
import { Icon } from '../../components/Icons'
import { threadsApi, useApi } from '../../lib/api'
import { formatCount, formatFullCount, formatRelative } from '../../lib/format'
import { useFavorites, type LibraryItem } from '../../lib/library'

const NETWORK = 'threads'


const truncate = (text: string, length: number) => (text.length > length ? `${text.slice(0, length).trimEnd()}…` : text)

// One-line preview of a post inside a favorite card.
const PostPreview = ({ post, label }: { post: ThreadsPost; label: string }) => (
  <Link to={`/threads/post/${post.code}`} className="favorite-post">
    <small className="muted">
      {label} · {formatRelative(post.created_at)}
    </small>
    <span>{truncate(post.text || '(sin texto)', 120)}</span>
    <small className="muted favorite-post-metrics">
      <Icon name="heart" size={13} /> {formatCount(post.likes)}
      <Icon name="reply" size={13} /> {formatCount(post.replies)}
    </small>
  </Link>
)

const RemoveButton = ({ item }: { item: LibraryItem }) => {
  const { toggle } = useFavorites(NETWORK)
  return (
    <button type="button" className="icon-button" onClick={() => toggle(item)} aria-label={`Quitar ${item.label} de favoritos`}>
      <Icon name="star" size={16} filled />
    </button>
  )
}

const CardSkeleton = () => (
  <div className="favorite-body">
    <div className="skeleton skeleton-line short" />
    <div className="skeleton skeleton-line" />
  </div>
)

const ProfileCard = ({ item }: { item: LibraryItem }) => {
  const profile = useApi<ThreadsProfile>(threadsApi.userByName(item.key))
  const threads = useApi<ThreadsUserThreads>(profile.status === 'success' ? threadsApi.userThreads(profile.data.id) : null)
  const latest = threads.status === 'success' ? threads.data.threads[0] : undefined

  return (
    <article className="favorite-card">
      <header className="favorite-head">
        <Link to={item.path} className="favorite-title">
          <Avatar src={profile.status === 'success' ? profile.data.profile_pics[0]?.url : item.image} name={item.key} size={44} />
          <span>
            <strong>
              {profile.status === 'success' ? profile.data.full_name || item.key : item.label}
              {profile.status === 'success' && profile.data.is_verified && <VerifiedBadge />}
            </strong>
            <span className="muted">@{item.key}</span>
          </span>
        </Link>
        <RemoveButton item={item} />
      </header>
      {profile.status === 'success' && (
        <p className="favorite-stat">
          <strong title={formatFullCount(profile.data.follower_count)}>{formatCount(profile.data.follower_count)}</strong>{' '}
          <span className="muted">seguidores</span>
        </p>
      )}
      {profile.status === 'error' && <p className="muted">No se pudo cargar el perfil.</p>}
      {latest ? <PostPreview post={latest} label="Último hilo" /> : profile.status !== 'error' && threads.status !== 'success' && <CardSkeleton />}
    </article>
  )
}

const TagCard = ({ item }: { item: LibraryItem }) => {
  const tag = useApi<ThreadsTag>(threadsApi.tag(item.key))
  const top = tag.status === 'success' ? tag.data.threads[0] : undefined

  return (
    <article className="favorite-card">
      <header className="favorite-head">
        <Link to={item.path} className="favorite-title">
          <span className="suggestion-icon large">#</span>
          <span>
            <strong>{item.key}</strong>
            <span className="muted">Tag</span>
          </span>
        </Link>
        <RemoveButton item={item} />
      </header>
      {tag.status === 'success' && (tag.data.total_threads || tag.data.recent_threads) && (
        <p className="favorite-stat">
          {tag.data.total_threads && (
            <>
              <strong>{tag.data.total_threads}</strong> <span className="muted">hilos</span>
            </>
          )}
          {tag.data.recent_threads && (
            <>
              {' · '}
              <strong>{tag.data.recent_threads}</strong> <span className="muted">recientes</span>
            </>
          )}
        </p>
      )}
      {tag.status === 'error' && <p className="muted">No se pudo cargar el tag.</p>}
      {top ? <PostPreview post={top} label="Destacado" /> : tag.status === 'loading' && <CardSkeleton />}
    </article>
  )
}


// How a saved item of Threads looks on the home page: it loads what's new in it.
export const ThreadsFavoriteCard = ({ item }: { item: LibraryItem }) =>
  item.kind === 'tag' ? <TagCard item={item} /> : <ProfileCard item={item} />
