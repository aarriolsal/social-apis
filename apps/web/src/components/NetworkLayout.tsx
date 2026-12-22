import { NavLink, Outlet, useLocation } from 'react-router'
import { networkSearch } from '../lib/globalSource'
import { useFollowsIn } from '../lib/homeTabs'
import { isNetworkTab, networkById, networkTabs, type Network } from '../networks'
import { SmartSearch } from './SmartSearch'
import { NetworkMark } from './NetworkMark'

// A network's tabs, in the top bar: its logo (its «Para ti»), trends, live and «Perfil».
export const NetworkTabs = ({ network }: { network: Network }) => (
  <nav className="network-bar" aria-label={network.name}>
    {networkTabs(network).map((tab, index) => (
      <NavLink key={tab.to} to={tab.to} end={index === 0} className={index === 0 ? 'network-tab network-bar-home' : 'network-tab'}>
        {index === 0 && <NetworkMark network={network} size={24} />}
        {tab.label}
      </NavLink>
    ))}
  </nav>
)

// A network's pages: its tabs use the full width (always the same, so switching tabs doesn't
// move anything); the rest (a profile, a post) the reading column. While nothing of it is
// followed, its tabs open like the home page: a big search box, and the tabs under it.
export const NetworkLayout = ({ id }: { id: string }) => {
  const network = networkById(id)!
  const pathname = useLocation().pathname
  const onTab = isNetworkTab(network, pathname)
  const following = useFollowsIn(id)
  const search = networkSearch(id)

  if (onTab && !following)
    return (
      <div className="dashboard wide">
        <section className="dashboard-hero">
          <NetworkMark network={network} size={56} />
          <h1>{network.name}</h1>
          <p className="muted">{network.tagline}</p>
          {search && <SmartSearch source={search} size="large" autoFocus />}
        </section>
        <section className="personal-space">
          <nav className="tabs" aria-label={network.name}>
            {networkTabs(network).map((tab, index) => (
              <NavLink key={tab.to} to={tab.to} end={index === 0} className="tab" replace>
                {index === 0 ? 'Para ti' : tab.label}
              </NavLink>
            ))}
          </nav>
          <div className="network-page">
            <Outlet />
          </div>
        </section>
      </div>
    )

  return (
    <div className={onTab ? 'network-page' : 'network-page reading'}>
      <Outlet />
    </div>
  )
}
