import type { AccountStatus } from '@social-apis/accounts/api-types'
import { Following } from '../components/library/Following'
import { History } from '../components/library/History'
import { NetworkMark } from '../components/NetworkMark'
import { Tabs } from '../components/Tabs'
import { useAccounts } from '../lib/accounts'
import { useUpdateParams } from '../lib/useUpdateParams'
import { ALL_NETWORKS, useAllLibrary } from '../lib/library'
import { useTab, type Tab } from '../lib/useTab'
import { roleName, useCurrentUser } from '../lib/user'
import { NETWORKS } from '../networks'
import { NetworkAccounts } from './ProfileAccounts'
import { ProfileSettings } from './ProfileSettings'
import { t } from '../lib/i18n'

type ProfileTab = 'me' | 'following' | 'history' | 'accounts' | 'settings'

const TABS: Tab<ProfileTab>[] = [
  { id: 'me', label: t('profile.me') },
  { id: 'following', label: t('profile.following') },
  { id: 'history', label: t('profile.history') },
  { id: 'accounts', label: t('profile.accounts') },
  { id: 'settings', label: t('profile.settings') },
]

const ALL = NETWORKS.map((network) => network.id)
const ALL_WITH_GENERAL = [...ALL, ALL_NETWORKS]

// The tabs with how many each has: followed, in the history, and accounts connected of those
// that can have one.
const useCountedTabs = (): Tab<ProfileTab>[] => {
  const following = useAllLibrary(ALL, 'favorites').length
  const history = useAllLibrary(ALL_WITH_GENERAL, 'history').length
  const accounts = useAccounts()
  const usable = NETWORKS.filter((network) => network.account).map((network) => network.id)
  const connected = accounts?.filter((account) => account.status === 'ok').length
  const counts: Partial<Record<ProfileTab, number | string>> = {
    following,
    history,
    accounts: connected === undefined ? undefined : `${connected}/${usable.length}`,
  }
  return TABS.map((tab) => (counts[tab.id] === undefined ? tab : { ...tab, count: counts[tab.id] }))
}

// A network's account, as a tag: connected (with its @name), expired, not connected, or not
// needed (networks that work without a session).
const AccountTag = ({ account, needed }: { account: AccountStatus | undefined; needed: boolean }) => {
  if (account?.status === 'ok')
    return (
      <span className="profile-account">
        <span className="account-badge ok">{t('profile.connected')}</span>
        {account.username && <span className="muted">@{account.username}</span>}
      </span>
    )
  if (account?.connected) return <span className="account-badge warn">{t('profile.expired')}</span>
  return needed ? (
    <span className="account-badge">{t('profile.notConnected')}</span>
  ) : (
    <span className="account-badge outline">{t('profile.notNeeded')}</span>
  )
}

// Seguidos / Historial of every network, or of one (?red=<id>, where /<id>/perfil leads).
const useNetworkFilter = () => {
  const [params, update] = useUpdateParams()
  const only = NETWORKS.find((network) => network.id === params.get('red')) ?? null
  const choose = (id: string | null) => update({ red: id })
  return [only, choose] as const
}

const NetworkFilter = ({ only, onChoose }: { only: string | null; onChoose: (id: string | null) => void }) => (
  <div className="chips profile-filter" role="tablist" aria-label={t('profile.network')}>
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
        {network ? network.name : t('profile.all')}
      </button>
    ))}
  </div>
)

// «Tu perfil»: the user's details and, per network, what's there (the totals are in the tabs).
const Overview = () => {
  const user = useCurrentUser()
  const following = useAllLibrary(ALL, 'favorites')
  const history = useAllLibrary(ALL_WITH_GENERAL, 'history')
  const accounts = useAccounts()
  const count = (items: { network: string }[], id: string) => items.filter((item) => item.network === id).length

  return (
    <div className="profile-overview">
      <section className="profile-card" aria-label={t('profile.accountData')}>
        <h2>{t('profile.accountData')}</h2>
        <dl className="profile-fields">
          <div>
            <dt>{t('profile.name')}</dt>
            <dd>{user.name}</dd>
          </div>
          <div>
            <dt>{t('profile.username')}</dt>
            <dd>@{user.username}</dd>
          </div>
          <div>
            <dt>{t('profile.role')}</dt>
            <dd>
              <span className={`me-role ${user.role}`}>{roleName(user.role, user.role_name)}</span>
            </dd>
          </div>
        </dl>
      </section>

      <table className="profile-networks">
        <thead>
          <tr>
            <th>{t('profile.network')}</th>
            <th>{t('profile.following')}</th>
            <th>{t('profile.history')}</th>
            <th>{t('profile.account')}</th>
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
  const tabs = useCountedTabs()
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
            <span className={`me-role ${user.role}`}>{roleName(user.role, user.role_name)}</span>
          </h1>
          <p className="muted">@{user.username}</p>
        </div>
      </header>

      <Tabs tabs={tabs} current={tab} onSelect={setTab} />

      <div className="profile-tab">
        {tab === 'me' && <Overview />}
        {tab === 'following' && <FollowingTab />}
        {tab === 'history' && <HistoryTab />}
        {tab === 'accounts' && (
          <>
            <p className="muted profile-tab-intro">{t('profile.accountsIntro')}</p>
            <NetworkAccounts />
          </>
        )}
        {tab === 'settings' && <ProfileSettings />}
      </div>
    </div>
  )
}
