import { Link } from 'react-router'
import type { TikTokProfile } from '@social-apis/tiktok/api-types'
import { Avatar, VerifiedBadge } from '../../components/Avatar'
import { ApiExplorer } from '../../components/home/ApiExplorer'
import { FavoritesGrid } from '../../components/home/FavoritesGrid'
import { RecentList } from '../../components/home/RecentList'
import { Icon } from '../../components/Icons'
import { SmartSearch } from '../../components/SmartSearch'
import { tiktokApi, useApi } from '../../lib/api'
import { formatCount, formatFullCount } from '../../lib/format'
import { useFavorites, type LibraryItem } from '../../lib/library'
import { networkSource } from '../../lib/search'
import { ExploreVideos } from './Explore'
import { LiveRooms } from './Live'
import { tiktokSearch } from './searchAdapter'
import { NETWORK } from './shared'

const SEARCH = networkSource(tiktokSearch)

const EXAMPLES = [
  { to: '/tiktok/@nasa', label: '@nasa' },
  { to: '/tiktok/@tiktok', label: '@tiktok' },
  { to: '/tiktok/explore', label: 'Explorar' },
  { to: '/tiktok/live', label: 'Directos' },
]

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

export const TikTokHome = () => (
  <div className="home home-wide">
    <section className="home-hero">
      <h1>TikTok</h1>
      <p className="muted">
        Abre un perfil por su @nombre o pega el enlace de un vídeo. Sin sesión se ven perfiles con sus vídeos, cada vídeo con
        sus comentarios y relacionados, «Explorar» y los directos. Para buscar hace falta una cuenta conectada en «Cuentas».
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
      renderCard={(item) => <ProfileCard item={item} />}
      emptyHint={
        <>
          Pulsa <strong>Añadir a favoritos</strong> en un perfil para seguirlo desde aquí: verás sus seguidores, sus me gusta y
          si está en directo.
        </>
      }
    />

    <section className="home-section">
      <div className="section-head">
        <h2>Explorar</h2>
        <Link to="/tiktok/explore" className="text-button">
          Ver más →
        </Link>
      </div>
      <ExploreVideos category={120} limit={6} />
    </section>

    <section className="home-section">
      <div className="section-head">
        <h2>En directo</h2>
        <Link to="/tiktok/live" className="text-button">
          Ver todos →
        </Link>
      </div>
      <LiveRooms limit={6} />
    </section>

    <RecentList network={NETWORK} />

    <ApiExplorer apiBase="/api/tiktok" />
  </div>
)
