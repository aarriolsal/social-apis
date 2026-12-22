import type { CSSProperties } from 'react'
import { Link } from 'react-router'
import type { AccountStatus } from '@social-apis/browser/api-types'
import { Avatar } from '../components/Avatar'
import { Icon } from '../components/Icons'
import { NetworkMark } from '../components/NetworkMark'
import { SmartSearch } from '../components/SmartSearch'
import { ACCOUNTS_PATH, useApi } from '../lib/api'
import { formatRelative } from '../lib/format'
import { GLOBAL_SEARCH } from '../lib/globalSource'
import { clearHistory, removeVisit, useAllLibrary, type LibraryItem, type NetworkLibraryItem } from '../lib/library'
import { NETWORKS, networkById, type Network } from '../networks'

const ENABLED = NETWORKS.filter((network) => network.enabled)
const IDS = ENABLED.map((network) => network.id)
const RECENT_LIMIT = 12

const KIND_LABEL: Record<LibraryItem['kind'], string> = {
  profile: 'Perfil',
  post: 'Post',
  tag: 'Tema',
  search: 'Búsqueda',
  place: 'Lugar',
  community: 'Comunidad',
}

const NetworkCard = ({ network, account }: { network: Network; account: AccountStatus | undefined }) => (
  <Link to={network.path} className="network-card" style={{ '--network': network.color } as CSSProperties}>
    <span className="network-card-head">
      <NetworkMark network={network} size={34} />
      <span className="network-card-name">
        <strong>{network.name}</strong>
        {account?.status === 'ok' ? (
          <small className="account-pill ok">Cuenta conectada{account.username ? ` · @${account.username}` : ''}</small>
        ) : account?.status === 'expired' ? (
          <small className="account-pill warning">Sesión caducada</small>
        ) : null}
      </span>
      <Icon name="chevron" size={18} />
    </span>
    <span className="muted">{network.tagline}</span>
  </Link>
)

// Favorites, grouped by network; each network's card loads what's new in the item.
const Favorites = ({ items }: { items: NetworkLibraryItem[] }) => (
  <section>
    <div className="section-head">
      <h2>Favoritos</h2>
      {items.length > 0 && <span className="muted">{items.length}</span>}
    </div>
    {items.length === 0 ? (
      <p className="hint">
        Pulsa <strong>Añadir a favoritos</strong> en un perfil, tema o comunidad para seguirlo desde aquí: verás sus seguidores
        y lo último que ha publicado.
      </p>
    ) : (
      ENABLED.filter((network) => network.FavoriteCard && items.some((item) => item.network === network.id)).map((network) => {
        const Card = network.FavoriteCard!
        return (
          <div key={network.id} className="favorites-network">
            <h3 className="favorites-network-title">
              <NetworkMark network={network} size={18} /> {network.name}
            </h3>
            <div className="favorites-grid">
              {items
                .filter((item) => item.network === network.id)
                .map((item) => (
                  <Card key={`${item.kind}:${item.key}`} item={item} />
                ))}
            </div>
          </div>
        )
      })
    )}
  </section>
)

// What was opened lately, in every network.
const Recent = () => {
  const items = useAllLibrary(IDS, 'history').slice(0, RECENT_LIMIT)
  return (
    <section>
      <div className="section-head">
        <h2>Visto recientemente</h2>
        {items.length > 0 && (
          <button type="button" className="text-button" onClick={() => clearHistory(IDS)}>
            Borrar historial
          </button>
        )}
      </div>
      {items.length === 0 ? (
        <p className="hint">Los perfiles, posts y búsquedas que abras aparecerán aquí.</p>
      ) : (
        <ul className="library-list">
          {items.map((item) => {
            const network = networkById(item.network)
            return (
              <li key={`${item.network}:${item.kind}:${item.key}`} className="library-item">
                <Link to={item.path} className="library-row">
                  {item.image ? (
                    <Avatar src={item.image} name={item.label} size={36} />
                  ) : (
                    <span className="library-icon">{item.kind === 'tag' ? '#' : <Icon name="search" size={16} />}</span>
                  )}
                  <span className="library-text">
                    <strong>{item.label}</strong>
                    <small className="muted">
                      {KIND_LABEL[item.kind]}
                      {item.sublabel ? ` · ${item.sublabel}` : ''}
                    </small>
                  </span>
                  <span className="library-meta">
                    {network && <NetworkMark network={network} size={18} />}
                    <small className="muted">{formatRelative(new Date(item.at).toISOString())}</small>
                  </span>
                </Link>
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => removeVisit(item.network, item)}
                  aria-label={`Quitar ${item.label} del historial`}
                >
                  <Icon name="close" size={14} />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

export const HomePage = () => {
  const accounts = useApi<{ accounts: AccountStatus[] }>(ACCOUNTS_PATH)
  const favorites = useAllLibrary(IDS, 'favorites')
  const accountOf = (id: string) =>
    accounts.status === 'success' ? accounts.data.accounts.find((account) => account.network === id) : undefined

  return (
    <div className="dashboard wide">
      <section className="dashboard-hero">
        <h1>¿Qué quieres ver?</h1>
        <p className="muted">
          Busca a la vez en {ENABLED.map((network) => network.name).join(', ')}, o pega el enlace de un perfil, post o vídeo de
          cualquiera de ellas.
        </p>
        <SmartSearch source={GLOBAL_SEARCH} size="large" autoFocus />
      </section>

      <section>
        <div className="section-head">
          <h2>Redes</h2>
        </div>
        <div className="network-cards">
          {ENABLED.map((network) => (
            <NetworkCard key={network.id} network={network} account={accountOf(network.id)} />
          ))}
        </div>
      </section>

      <div className="home-columns">
        <Favorites items={favorites} />
        <Recent />
      </div>
    </div>
  )
}
