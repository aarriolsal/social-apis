import { Link } from 'react-router'
import type { ThreadsPost, ThreadsProfile, ThreadsTag, ThreadsUserThreads } from '@social-apis/threads/api-types'
import { Avatar, VerifiedBadge } from '../../components/Avatar'
import { ApiExplorer } from '../../components/home/ApiExplorer'
import { FavoritesGrid } from '../../components/home/FavoritesGrid'
import { RecentList } from '../../components/home/RecentList'
import { Icon } from '../../components/Icons'
import { SmartSearch } from '../../components/SmartSearch'
import { threadsApi, useApi } from '../../lib/api'
import { formatCount, formatFullCount, formatRelative } from '../../lib/format'
import { useFavorites, type LibraryItem } from '../../lib/library'
import { networkSource } from '../../lib/search'
import { threadsSearch } from './searchAdapter'

const NETWORK = 'threads'
const SEARCH = networkSource(threadsSearch)

const EXAMPLES = [
  { to: '/threads/@zuck', label: '@zuck' },
  { to: '/threads/@mosseri', label: '@mosseri' },
  { to: '/threads/tag/otan', label: '#otan' },
  { to: '/threads/tag/javascript', label: '#javascript' },
  { to: '/threads/post/DhJACmWiP3Y', label: 'Un post con respuestas' },
  { to: '/threads/search?q=inteligencia%20artificial', label: '«inteligencia artificial»' },
]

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

const FavoriteCard = ({ item }: { item: LibraryItem }) =>
  item.kind === 'tag' ? <TagCard item={item} /> : <ProfileCard item={item} />

export const ThreadsHome = () => (
  <div className="home home-wide">
    <section className="home-hero">
      <h1>Threads</h1>
      <p className="muted">
        Busca solo en Threads: perfiles, tags, posts o cualquier texto. Las sugerencias salen de Threads mientras escribes.
      </p>
      <SmartSearch source={SEARCH} size="large" autoFocus />
      <ul className="chips examples" aria-label="Ejemplos">
        {EXAMPLES.map((example) => (
          <li key={example.to}>
            <Link to={example.to} className="chip">
              {example.label}
            </Link>
          </li>
        ))}
      </ul>
    </section>

    <FavoritesGrid
      network={NETWORK}
      renderCard={(item) => <FavoriteCard item={item} />}
      emptyHint={
        <>
          Pulsa <strong>Añadir a favoritos</strong> en un perfil o un tag para seguirlo desde aquí: verás sus seguidores, su
          último hilo o sus contadores.
        </>
      }
    />

    <RecentList network={NETWORK} />

    <ApiExplorer apiBase="/api/threads" />
  </div>
)
