import { Link } from 'react-router'
import type { InstagramLocation, InstagramMediaSummary, InstagramPopular, InstagramProfile } from '@social-apis/instagram/api-types'
import { Avatar, VerifiedBadge } from '../../components/Avatar'
import { ApiExplorer } from '../../components/home/ApiExplorer'
import { FavoritesGrid } from '../../components/home/FavoritesGrid'
import { RecentList } from '../../components/home/RecentList'
import { Icon } from '../../components/Icons'
import { SmartSearch } from '../../components/SmartSearch'
import { instagramApi, useApi } from '../../lib/api'
import { formatCount, formatFullCount } from '../../lib/format'
import { useFavorites, type LibraryItem } from '../../lib/library'
import { networkSource } from '../../lib/search'
import { instagramSearch } from './searchAdapter'
import { NETWORK } from './shared'

const SEARCH = networkSource(instagramSearch)

const EXAMPLES = [
  { to: '/instagram/@midu.dev', label: '@midu.dev' },
  { to: '/instagram/@nasa', label: '@nasa' },
  { to: '/instagram/p/DhGSoV5DadM', label: 'Un carrusel' },
  { to: '/instagram/popular/otan', label: 'Populares: otan' },
  { to: '/instagram/popular/inteligencia-artificial', label: 'Populares: inteligencia artificial' },
]

const Thumbs = ({ items }: { items: InstagramMediaSummary[] }) => (
  <div className="favorite-thumbs">
    {items.slice(0, 3).map((item) => (
      <Link key={item.id} to={`/instagram/p/${item.code}`} title={item.caption.slice(0, 120)}>
        {item.thumbnail_url && <img src={item.thumbnail_url} alt="" loading="lazy" referrerPolicy="no-referrer" />}
      </Link>
    ))}
  </div>
)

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

const ProfileCard = ({ item }: { item: LibraryItem }) => {
  const profile = useApi<InstagramProfile>(instagramApi.user(item.key))
  const data = profile.status === 'success' ? profile.data : null

  return (
    <article className="favorite-card">
      <header className="favorite-head">
        <Link to={item.path} className="favorite-title">
          <Avatar src={data?.profile_pic_url ?? item.image} name={item.key} size={44} />
          <span>
            <strong>
              {data?.full_name || item.label}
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
            <p className="favorite-stat">
              <strong title={formatFullCount(data.followers)}>{formatCount(data.followers)}</strong>{' '}
              <span className="muted">seguidores</span>
            </p>
          )}
          <Thumbs items={data.posts} />
        </>
      ) : profile.status === 'error' ? (
        <p className="muted">No se pudo cargar el perfil.</p>
      ) : (
        <Skeleton />
      )}
    </article>
  )
}

const PlaceCard = ({ item }: { item: LibraryItem }) => {
  const place = useApi<InstagramLocation>(instagramApi.location(item.key))
  const data = place.status === 'success' ? place.data : null

  return (
    <article className="favorite-card">
      <header className="favorite-head">
        <Link to={item.path} className="favorite-title">
          <span className="suggestion-icon large">📍</span>
          <span>
            <strong>{data?.name ?? item.label.replace(/^📍 /, '')}</strong>
            <span className="muted">{data?.category ?? item.sublabel ?? 'Ubicación'}</span>
          </span>
        </Link>
        <RemoveButton item={item} />
      </header>
      {data ? (
        <>
          {data.posts_count != null && (
            <p className="favorite-stat">
              <strong>{formatCount(data.posts_count)}</strong> <span className="muted">publicaciones</span>
            </p>
          )}
          <Thumbs items={data.posts} />
        </>
      ) : place.status === 'error' ? (
        <p className="muted">No se pudo cargar la ubicación.</p>
      ) : (
        <Skeleton />
      )}
    </article>
  )
}

const PopularCard = ({ item }: { item: LibraryItem }) => {
  const popular = useApi<InstagramPopular>(instagramApi.popular(item.key))
  const data = popular.status === 'success' ? popular.data : null
  const plays = data?.reels.reduce((sum, reel) => sum + (reel.plays ?? 0), 0) ?? 0

  return (
    <article className="favorite-card">
      <header className="favorite-head">
        <Link to={item.path} className="favorite-title">
          <span className="suggestion-icon large">#</span>
          <span>
            <strong className="capitalize">{item.label}</strong>
            <span className="muted">Populares</span>
          </span>
        </Link>
        <RemoveButton item={item} />
      </header>
      {data ? (
        <>
          <p className="favorite-stat">
            <strong>{formatCount(plays)}</strong> <span className="muted">reproducciones en {data.reels.length} reels</span>
          </p>
          <Thumbs items={data.reels} />
        </>
      ) : popular.status === 'error' ? (
        <p className="muted">No se pudo cargar el tema.</p>
      ) : (
        <Skeleton />
      )}
    </article>
  )
}

export const InstagramHome = () => (
  <div className="home home-wide">
    <section className="home-hero">
      <h1>Instagram</h1>
      <p className="muted">
        Busca perfiles por nombre, pega un enlace de un post o reel, o escribe un tema para ver sus reels más vistos. Los
        perfiles se buscan a través de Threads, así que solo salen cuentas que también tienen Threads.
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
      renderCard={(item) =>
        item.kind === 'tag' ? <PopularCard item={item} /> : item.kind === 'place' ? <PlaceCard item={item} /> : <ProfileCard item={item} />
      }
      emptyHint={
        <>
          Pulsa <strong>Añadir a favoritos</strong> en un perfil o en un tema popular para seguirlo desde aquí: verás sus
          seguidores y últimas publicaciones, o sus reels más vistos.
        </>
      }
    />

    <RecentList network={NETWORK} />

    <ApiExplorer apiBase="/api/instagram" />
  </div>
)
