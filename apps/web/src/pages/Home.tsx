import type { CSSProperties } from 'react'
import { Link } from 'react-router'
import type { AccountStatus } from '@social-apis/browser/api-types'
import { Icon } from '../components/Icons'
import { ForYouTab, ProfileTab } from '../components/library/PersonalSpace'
import { NetworkMark } from '../components/NetworkMark'
import { SmartSearch } from '../components/SmartSearch'
import { Tabs } from '../components/Tabs'
import { ACCOUNTS_PATH, useApi } from '../lib/api'
import { GLOBAL_SEARCH } from '../lib/globalSource'
import { HOME_NETWORKS, homeTabs, useFollowsAnything, type HomeTab } from '../lib/homeTabs'
import { useTab } from '../lib/useTab'
import { HomeLive, HomeTrends } from './HomeDiscover'
import { NETWORKS, type Network } from '../networks'

const ENABLED = NETWORKS.filter((network) => network.enabled)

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

const Networks = () => {
  const accounts = useApi<{ accounts: AccountStatus[] }>(ACCOUNTS_PATH)
  const accountOf = (id: string) =>
    accounts.status === 'success' ? accounts.data.accounts.find((account) => account.network === id) : undefined
  return (
    <div className="network-cards">
      {ENABLED.map((network) => (
        <NetworkCard key={network.id} network={network} account={accountOf(network.id)} />
      ))}
    </div>
  )
}

const TabContent = ({ tab }: { tab: HomeTab }) => {
  if (tab === 'networks') return <Networks />
  if (tab === 'for-you') return <ForYouTab networks={HOME_NETWORKS} />
  if (tab === 'trends') return <HomeTrends />
  if (tab === 'live') return <HomeLive />
  return <ProfileTab networks={HOME_NETWORKS} />
}

export const HomePage = () => {
  const following = useFollowsAnything()
  const tabs = homeTabs(following)
  const [tab, setTab] = useTab(tabs)

  // Following something: the tabs and the search box are in the top bar, like in a network,
  // and «Para ti» comes first.
  if (following)
    return (
      <div className="network-page">
        <TabContent tab={tab} />
      </div>
    )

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

      <section className="personal-space">
        <Tabs tabs={tabs} current={tab} onSelect={setTab} />
        <TabContent tab={tab} />
      </section>
    </div>
  )
}
