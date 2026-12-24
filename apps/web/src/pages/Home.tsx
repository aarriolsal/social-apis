import type { CSSProperties } from 'react'
import { Link } from 'react-router'
import type { AccountStatus } from '@social-apis/accounts/api-types'
import { Icon } from '../components/Icons'
import { ForYouTab } from '../components/library/PersonalSpace'
import { NetworkMark } from '../components/NetworkMark'
import { SmartSearch } from '../components/SmartSearch'
import { Tabs } from '../components/Tabs'
import { useAccounts } from '../lib/accounts'
import { globalSearchSource } from '../app/globalSource'
import { homeNetworks, homeTabs, useFollowsAnything, type HomeTab } from '../app/homeTabs'
import { useTab } from '../lib/useTab'
import { HomeExplore } from './HomeExplore'
import { HomeLive } from './HomeLive'
import { HomeTrends } from './HomeTrends'
import { listNames, NETWORKS, UPCOMING, type Network, type UpcomingNetwork } from '../networks'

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

// A network on its way: what it will offer, not a link yet.
const UpcomingCard = ({ network }: { network: UpcomingNetwork }) => (
  <div className="network-card upcoming" style={{ '--network': network.color } as CSSProperties} aria-disabled="true">
    <span className="network-card-head">
      <NetworkMark network={network} size={34} />
      <span className="network-card-name">
        <strong>{network.name}</strong>
        <small className="account-pill soon">Próximamente</small>
      </span>
    </span>
    <span className="muted">{network.tagline}</span>
  </div>
)

const Networks = () => {
  const accounts = useAccounts()
  const accountOf = (id: string) => accounts?.find((account) => account.network === id)
  return (
    <>
      <div className="network-cards">
        {NETWORKS.map((network) => (
          <NetworkCard key={network.id} network={network} account={accountOf(network.id)} />
        ))}
      </div>
      {UPCOMING.length > 0 && (
        <>
          <h2 className="section-title">Próximamente</h2>
          <div className="network-cards">
            {UPCOMING.map((network) => (
              <UpcomingCard key={network.id} network={network} />
            ))}
          </div>
        </>
      )}
    </>
  )
}

const TabContent = ({ tab }: { tab: HomeTab }) => {
  if (tab === 'networks') return <Networks />
  if (tab === 'following') return <ForYouTab networks={homeNetworks()} />
  if (tab === 'explore') return <HomeExplore />
  if (tab === 'trends') return <HomeTrends />
  if (tab === 'live') return <HomeLive />
  return <Networks />
}

export const HomePage = () => {
  const following = useFollowsAnything()
  const tabs = homeTabs(following)
  const [tab, setTab] = useTab(tabs)

  // Following something: the tabs and the search box are in the top bar, like in a network,
  // and «Siguiendo» comes first.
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
          Busca a la vez en {listNames(NETWORKS)}, o pega el enlace de un perfil, post o vídeo de cualquiera de ellas.
        </p>
        <SmartSearch source={globalSearchSource()} size="large" autoFocus />
      </section>

      <section className="personal-space">
        <Tabs tabs={tabs} current={tab} onSelect={setTab} />
        <TabContent tab={tab} />
      </section>
    </div>
  )
}
