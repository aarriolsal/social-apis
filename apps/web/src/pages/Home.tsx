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
import { useAllLibrary, type LibraryItem, type NetworkLibraryItem } from '../lib/library'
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
  <article className="network-card" style={{ '--network': network.color } as CSSProperties}>
    <Link to={network.path} className="network-card-head">
      <NetworkMark network={network} size={34} />
      <span className="network-card-name">
        <strong>{network.name}</strong>
        {account?.status === 'ok' ? (
          <small className="account-pill ok">Cuenta conectada{account.username ? ` · @${account.username}` : ''}</small>
        ) : account?.status === 'expired' ? (
          <small className="account-pill warning">Sesión caducada</small>
        ) : (
          <small className="account-pill">Sin cuenta</small>
        )}
      </span>
      <Icon name="chevron" size={18} />
    </Link>
    <p className="muted">{network.tagline}</p>
    <ul className="network-card-links">
      <li>
        <Link to={network.path}>Inicio</Link>
      </li>
      {network.links.map((link) => (
        <li key={link.to}>
          <Link to={link.to}>{link.label}</Link>
        </li>
      ))}
      <li>
        <Link to={`/explorer?network=${network.id}`}>API</Link>
      </li>
    </ul>
  </article>
)

const ItemRow = ({ item }: { item: NetworkLibraryItem }) => {
  const network = networkById(item.network)
  return (
    <li>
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
    </li>
  )
}

const LibraryPanel = ({ title, items, empty }: { title: string; items: NetworkLibraryItem[]; empty: string }) => (
  <section className="panel">
    <div className="section-head">
      <h2>{title}</h2>
      {items.length > 0 && <span className="muted">{items.length}</span>}
    </div>
    {items.length ? (
      <ul className="library-list">
        {items.map((item) => (
          <ItemRow key={`${item.network}:${item.kind}:${item.key}`} item={item} />
        ))}
      </ul>
    ) : (
      <p className="hint">{empty}</p>
    )}
  </section>
)

export const HomePage = () => {
  const accounts = useApi<{ accounts: AccountStatus[] }>(ACCOUNTS_PATH)
  const favorites = useAllLibrary(IDS, 'favorites')
  const history = useAllLibrary(IDS, 'history')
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
          <Link to="/accounts" className="text-button">
            Gestionar cuentas →
          </Link>
        </div>
        <div className="network-cards">
          {ENABLED.map((network) => (
            <NetworkCard key={network.id} network={network} account={accountOf(network.id)} />
          ))}
        </div>
      </section>

      <div className="dashboard-columns">
        <LibraryPanel
          title="Favoritos"
          items={favorites}
          empty="Pulsa «Añadir a favoritos» en un perfil, tema o comunidad para tenerlo a mano aquí."
        />
        <LibraryPanel
          title="Visto recientemente"
          items={history.slice(0, RECENT_LIMIT)}
          empty="Los perfiles, posts y búsquedas que abras aparecerán aquí."
        />
      </div>

      <Link to="/explorer" className="explorer-banner">
        <Icon name="terminal" size={22} />
        <span>
          <strong>Explorador de la API</strong>
          <small className="muted">Prueba cualquier endpoint de las {ENABLED.length} redes y copia el código para usarlo.</small>
        </span>
        <Icon name="chevron" size={18} />
      </Link>
    </div>
  )
}
