import { useSearchParams } from 'react-router'
import type { AccountStatus } from '@social-apis/accounts/api-types'
import { Following } from '../components/library/Following'
import { History } from '../components/library/History'
import { NetworkMark } from '../components/NetworkMark'
import { Tabs } from '../components/Tabs'
import { useAccounts } from '../lib/accounts'
import { ALL_NETWORKS, useAllLibrary } from '../lib/library'
import { useTab, type Tab } from '../lib/useTab'
import { ROLE_LABEL, useCurrentUser } from '../lib/user'
import { NETWORKS } from '../networks'
import { NetworkAccounts } from './ProfileAccounts'

type ProfileTab = 'me' | 'following' | 'history' | 'accounts'

const TABS: Tab<ProfileTab>[] = [
  { id: 'me', label: 'Tu perfil' },
  { id: 'following', label: 'Seguidos' },
  { id: 'history', label: 'Historial' },
  { id: 'accounts', label: 'Cuentas' },
]

const ALL = NETWORKS.map((network) => network.id)
const ALL_WITH_GENERAL = [...ALL, ALL_NETWORKS]

// A network's account, as a tag: connected (with its @name), expired, not connected, or not
// needed (networks that work without a session).
const AccountTag = ({ account, needed }: { account: AccountStatus | undefined; needed: boolean }) => {
  if (account?.status === 'ok')
    return (
      <span className="profile-account">
        <span className="account-badge ok">Conectada</span>
        {account.username && <span className="muted">@{account.username}</span>}
      </span>
    )
  if (account?.connected) return <span className="account-badge warn">Caducada</span>
  return needed ? <span className="account-badge">Sin conectar</span> : <span className="account-badge outline">No hace falta</span>
}

// Seguidos / Historial of every network, or of one (?red=<id>, where /<id>/perfil leads).
const useNetworkFilter = () => {
  const [params, setParams] = useSearchParams()
  const only = NETWORKS.find((network) => network.id === params.get('red')) ?? null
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
  return [only, choose] as const
}

const NetworkFilter = ({ only, onChoose }: { only: string | null; onChoose: (id: string | null) => void }) => (
  <div className="chips profile-filter" role="tablist" aria-label="Red">
    {[null, ...NETWORKS].map((network) => (
      <button
        key={network?.id ?? 'all'}
        type="button"
        role="tab"
        aria-selected={only === (network?.id ?? null)}
        className={only === (network?.id ?? null) ? 'chip active' : 'chip'}
        onClick={() => onChoose(network?.id ?? null)}
      >
        {network && <NetworkMark network={network} size={16} />}
        {network ? network.name : 'Todas'}
      </button>
    ))}
  </div>
)

// «Tu perfil»: the user's details, the totals (each opens its tab) and, per network, what's there.
const Overview = ({ onOpen }: { onOpen: (tab: ProfileTab) => void }) => {
  const user = useCurrentUser()
  const following = useAllLibrary(ALL, 'favorites')
  const history = useAllLibrary(ALL_WITH_GENERAL, 'history')
  const accounts = useAccounts()
  const connected = accounts?.filter((account) => account.status === 'ok').length
  const count = (items: { network: string }[], id: string) => items.filter((item) => item.network === id).length

  return (
    <div className="profile-overview">
      <section className="profile-card" aria-label="Datos de la cuenta">
        <h2>Datos de la cuenta</h2>
        <dl className="profile-fields">
          <div>
            <dt>Nombre</dt>
            <dd>{user.name}</dd>
          </div>
          <div>
            <dt>Usuario</dt>
            <dd>@{user.username}</dd>
          </div>
          <div>
            <dt>Rol</dt>
            <dd>
              <span className={`me-role ${user.role}`}>{ROLE_LABEL[user.role]}</span>
            </dd>
          </div>
        </dl>
      </section>

      <div className="profile-stats">
        <button type="button" onClick={() => onOpen('following')}>
          <strong>{following.length}</strong>
          <span>Seguidos</span>
        </button>
        <button type="button" onClick={() => onOpen('history')}>
          <strong>{history.length}</strong>
          <span>En el historial</span>
        </button>
        <button type="button" onClick={() => onOpen('accounts')}>
          <strong>{connected ?? '–'}</strong>
          <span>{connected === 1 ? 'Cuenta conectada' : 'Cuentas conectadas'}</span>
        </button>
      </div>

      <table className="profile-networks">
        <thead>
          <tr>
            <th>Red</th>
            <th>Seguidos</th>
            <th>Historial</th>
            <th>Cuenta</th>
          </tr>
        </thead>
        <tbody>
          {NETWORKS.map((network) => {
            const account = accounts?.find((item) => item.network === network.id)
            return (
              <tr key={network.id}>
                <td>
                  <span className="profile-network-name">
                    <NetworkMark network={network} size={20} />
                    {network.name}
                  </span>
                </td>
                <td>{count(following, network.id)}</td>
                <td>{count(history, network.id)}</td>
                <td>
                  <AccountTag account={account} needed={Boolean(network.account)} />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

const FollowingTab = () => {
  const [only, choose] = useNetworkFilter()
  const items = useAllLibrary(only ? [only.id] : ALL, 'favorites')
  return (
    <>
      <NetworkFilter only={only?.id ?? null} onChoose={choose} />
      <Following items={items} />
    </>
  )
}

const HistoryTab = () => {
  const [only, choose] = useNetworkFilter()
  // All of them also brings the general searches.
  const networks = only ? [only.id] : [...ALL, ALL_NETWORKS]
  const items = useAllLibrary(networks, 'history')
  return (
    <>
      <NetworkFilter only={only?.id ?? null} onChoose={choose} />
      <History items={items} networks={networks} />
    </>
  )
}

// Everything personal, by tabs: a summary, what you follow, what you opened and the
// networks' accounts.
export const ProfilePage = () => {
  const [tab, setTab] = useTab(TABS)
  const user = useCurrentUser()

  return (
    <div className="profile-page wide">
      <header className="me-header">
        <span className="me-avatar" aria-hidden="true">
          {user.name[0].toUpperCase()}
        </span>
        <div className="me-title">
          <h1>
            {user.name}
            <span className={`me-role ${user.role}`}>{ROLE_LABEL[user.role]}</span>
          </h1>
          <p className="muted">@{user.username}</p>
        </div>
      </header>

      <Tabs tabs={TABS} current={tab} onSelect={setTab} />

      <div className="profile-tab">
        {tab === 'me' && <Overview onOpen={setTab} />}
        {tab === 'following' && <FollowingTab />}
        {tab === 'history' && <HistoryTab />}
        {tab === 'accounts' && (
          <>
            <p className="muted profile-tab-intro">
              Solo para lo que pide sesión, como buscar en X o TikTok. Inicia sesión en tu navegador y envíala con la extensión.
            </p>
            <NetworkAccounts />
          </>
        )}
      </div>
    </div>
  )
}
