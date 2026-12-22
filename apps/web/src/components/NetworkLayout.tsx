import { NavLink, Outlet, useLocation } from 'react-router'
import { networkById, networkTabs, type Network } from '../networks'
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
// move anything); the rest (a profile, a post) the reading column.
export const NetworkLayout = ({ id }: { id: string }) => {
  const network = networkById(id)!
  const pathname = useLocation().pathname.replace(/\/$/, '')
  const onTab = networkTabs(network).some((tab) => tab.to === pathname)
  return (
    <div className={onTab ? 'network-page' : 'network-page reading'}>
      <Outlet />
    </div>
  )
}
