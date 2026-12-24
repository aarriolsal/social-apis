import { NavLink, Outlet, useLocation } from 'react-router'
import { isNetworkTab, networkTabs, type Network } from '../networks'
import { NetworkMark } from '../components/NetworkMark'

// A network's tabs, in the top bar: its logo (its «Siguiendo»), trends and live.
export const NetworkTabs = ({ network }: { network: Network }) => (
  <nav className="network-bar" aria-label={network.name}>
    {networkTabs(network).map((tab, index) => (
      <NavLink
        key={tab.to}
        to={tab.to}
        end={index === 0}
        className={index === 0 ? 'network-tab network-bar-home' : 'network-tab'}
        // Any tab, the current one too, goes back to the top.
        onClick={(event) =>
          window.scrollTo({ top: 0, behavior: event.currentTarget.getAttribute('aria-current') === 'page' ? 'smooth' : 'instant' })
        }
      >
        {index === 0 && <NetworkMark network={network} size={24} />}
        {tab.label}
      </NavLink>
    ))}
  </nav>
)

// A network's pages: its tabs use the full width (always the same, so switching tabs doesn't
// move anything); the rest (a profile, a post) the reading column.
export const NetworkLayout = ({ network }: { network: Network }) => {
  const onTab = isNetworkTab(network, useLocation().pathname)
  return (
    <div className={onTab ? 'network-page' : 'network-page reading'}>
      <Outlet />
    </div>
  )
}
