import { Link } from 'react-router'
import type { TikTokProfile } from '@social-apis/tiktok/api-types'
import { Avatar, VerifiedBadge } from '../../components/Avatar'
import { Icon } from '../../components/Icons'
import { tiktokApi, useApi } from '../../lib/api'
import { formatCount, formatFullCount } from '../../lib/format'
import { useFavorites, type LibraryItem } from '../../lib/library'
import { NETWORK } from './shared'



const ProfileCard = ({ item }: { item: LibraryItem }) => {
  const { toggle } = useFavorites(NETWORK)
  const profile = useApi<TikTokProfile>(tiktokApi.user(item.key))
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
        <button type="button" className="icon-button" onClick={() => toggle(item)} aria-label={`Quitar ${item.label} de favoritos`}>
          <Icon name="star" size={16} filled />
        </button>
      </header>
      {data ? (
        <p className="favorite-stat">
          {data.followers != null && (
            <span title={formatFullCount(data.followers)}>
              <strong>{formatCount(data.followers)}</strong> <span className="muted">seguidores</span>
            </span>
          )}
          {data.likes != null && (
            <span>
              {' · '}
              <strong>{formatCount(data.likes)}</strong> <span className="muted">me gusta</span>
            </span>
          )}
          {data.live_room_id && <span className="live-badge small">● En directo</span>}
        </p>
      ) : profile.status === 'error' ? (
        <p className="muted">No se pudo cargar el perfil.</p>
      ) : (
        <div className="favorite-body">
          <div className="skeleton skeleton-line short" />
        </div>
      )}
    </article>
  )
}

// How a saved item of TikTok looks on the home page: it loads what's new in it.
export const TikTokFavoriteCard = ({ item }: { item: LibraryItem }) =>
  <ProfileCard item={item} />
