import { useSearchParams } from 'react-router'
import { NetworkAccounts } from './ProfileAccounts'
import { Icon } from '../components/Icons'
import { Following } from '../components/library/Following'
import { History } from '../components/library/History'
import { NetworkMark } from '../components/NetworkMark'
import { useAccounts } from '../lib/accounts'
import { useAllLibrary, useInDatabase } from '../lib/library'
import { NETWORKS } from '../networks'

const ALL = NETWORKS.map((network) => network.id)

const Stat = ({ value, label }: { value: number | string; label: string }) => (
  <li>
    <strong>{value}</strong>
    <span className="muted">{label}</span>
  </li>
)

// Everything personal in one place: the networks' accounts, what you follow and what you
// opened (all networks, or one: ?red=<id>, which old /<id>/perfil links lead to).
export const ProfilePage = () => {
  const [params, setParams] = useSearchParams()
  const only = NETWORKS.find((network) => network.id === params.get('red')) ?? null
  const networks = only ? [only.id] : ALL
  const following = useAllLibrary(networks, 'favorites')
  const history = useAllLibrary(networks, 'history')
  const allFollowing = useAllLibrary(ALL, 'favorites').length
  const allHistory = useAllLibrary(ALL, 'history').length
  const accounts = useAccounts()
  const inDatabase = useInDatabase()
  const connected = accounts?.filter((account) => account.status === 'ok').length

  const choose = (id: string | null) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (id) next.set('red', id)
        else next.delete('red')
        return next
      },
      { replace: true },
    )

  return (
    <div className="profile-page wide">
      <header className="me-header">
        <span className="me-avatar" aria-hidden="true">
          <Icon name="user" size={30} />
        </span>
        <div className="me-title">
          <h1>Tu perfil</h1>
          <p className="muted">
            {inDatabase
              ? 'Lo que sigues y tu historial se guardan en la base de datos del servidor.'
              : 'Lo que sigues y tu historial se guardan en este navegador.'}
          </p>
        </div>
        <ul className="me-stats">
          <Stat value={allFollowing} label="seguidos" />
          <Stat value={allHistory} label="en el historial" />
          {connected != null && <Stat value={connected} label={connected === 1 ? 'cuenta conectada' : 'cuentas conectadas'} />}
        </ul>
      </header>

      <section className="me-section">
        <div className="me-section-head">
          <h2>Cuentas de las redes</h2>
          <p className="muted">Solo para lo que pide sesión, como buscar en X o ver los vídeos de un perfil de TikTok.</p>
        </div>
        <NetworkAccounts />
      </section>

      <section className="me-section">
        <div className="me-section-head with-filter">
          <h2>Lo que sigues y lo que has visto</h2>
          <div className="chips" role="tablist" aria-label="Red">
            {[null, ...NETWORKS].map((network) => (
              <button
                key={network?.id ?? 'all'}
                type="button"
                role="tab"
                aria-selected={(only?.id ?? null) === (network?.id ?? null)}
                className={(only?.id ?? null) === (network?.id ?? null) ? 'chip active' : 'chip'}
                onClick={() => choose(network?.id ?? null)}
              >
                {network && <NetworkMark network={network} size={16} />}
                {network ? network.name : 'Todas'}
              </button>
            ))}
          </div>
        </div>
        <div className="home-columns">
          <Following items={following} />
          <History items={history} networks={networks} />
        </div>
      </section>
    </div>
  )
}
