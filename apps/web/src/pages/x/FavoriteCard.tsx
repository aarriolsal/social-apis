import { Link } from 'react-router'
import type { XCommunity, XCommunityPosts, XPost, XProfile, XUserPosts } from '@social-apis/x/api-types'
import { Avatar, VerifiedBadge } from '../../components/Avatar'
import { Icon } from '../../components/Icons'
import { useApi, xApi } from '../../lib/api'
import { formatCount, formatFullCount, formatRelative } from '../../lib/format'
import { useFavorites, type LibraryItem } from '../../lib/library'
import { NETWORK } from './shared'



const RemoveButton = ({ item }: { item: LibraryItem }) => {
  const { toggle } = useFavorites(NETWORK)
  return (
    <button type="button" className="icon-button" onClick={() => toggle(item)} aria-label={`Quitar ${item.label} de favoritos`}>
      <Icon name="star" size={16} filled />
    </button>
  )
}

const Skeleton = () => (
  <div className="favorite-body">
    <div className="skeleton skeleton-line short" />
    <div className="skeleton skeleton-line" />
  </div>
)

// The latest post of a favorite, as a one-line preview.
const LatestPost = ({ post }: { post: XPost | undefined }) =>
  post ? (
    <Link to={`/x/status/${post.id}`} className="favorite-post">
      <span className="favorite-post-text">{post.text || '(multimedia)'}</span>
      <small className="muted">
        {post.created_at && formatRelative(post.created_at)} · ♥ {formatCount(post.likes)}
      </small>
    </Link>
  ) : null

const ProfileCard = ({ item }: { item: LibraryItem }) => {
  const profile = useApi<XProfile>(xApi.user(item.key))
  const posts = useApi<XUserPosts>(xApi.userPosts(item.key))
  const data = profile.status === 'success' ? profile.data : null

  return (
    <article className="favorite-card">
      <header className="favorite-head">
        <Link to={item.path} className="favorite-title">
          <Avatar src={data?.avatar_url ?? item.image} name={item.key} size={40} />
          <span>
            <strong>
              {data?.name ?? item.sublabel ?? item.key}
              {data?.is_verified && <VerifiedBadge />}
            </strong>
            <span className="muted">@{item.key}</span>
          </span>
        </Link>
        <RemoveButton item={item} />
      </header>
      {data ? (
        <>
          {data.followers != null && (
            <p className="favorite-stat" title={formatFullCount(data.followers)}>
              <strong>{formatCount(data.followers)}</strong> <span className="muted">seguidores</span>
            </p>
          )}
          {posts.status === 'success' && <LatestPost post={posts.data.posts[0]} />}
        </>
      ) : profile.status === 'error' ? (
        <p className="muted">No se pudo cargar el perfil.</p>
      ) : (
        <Skeleton />
      )}
    </article>
  )
}

const CommunityCard = ({ item }: { item: LibraryItem }) => {
  const community = useApi<XCommunity>(xApi.community(item.key))
  const posts = useApi<XCommunityPosts>(xApi.communityPosts(item.key))
  const data = community.status === 'success' ? community.data : null

  return (
    <article className="favorite-card">
      <header className="favorite-head">
        <Link to={item.path} className="favorite-title">
          <span className="suggestion-icon large">👥</span>
          <span>
            <strong>{data?.name ?? item.label}</strong>
            <span className="muted">{data?.topic ?? item.sublabel ?? 'Comunidad'}</span>
          </span>
        </Link>
        <RemoveButton item={item} />
      </header>
      {data ? (
        <>
          {data.members != null && (
            <p className="favorite-stat">
              <strong>{formatCount(data.members)}</strong> <span className="muted">miembros</span>
            </p>
          )}
          {posts.status === 'success' && <LatestPost post={posts.data.posts[0]} />}
        </>
      ) : community.status === 'error' ? (
        <p className="muted">No se pudo cargar la comunidad.</p>
      ) : (
        <Skeleton />
      )}
    </article>
  )
}

// How a saved item of X looks on the home page: it loads what's new in it.
export const XFavoriteCard = ({ item }: { item: LibraryItem }) =>
  (item.kind === 'community' ? <CommunityCard item={item} /> : <ProfileCard item={item} />)
