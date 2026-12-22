import type { CSSProperties } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { networkById } from '../networks'
import { Icon } from './Icons'
import { NetworkMark } from './NetworkMark'

// The header every page of a network shares: its name, what it offers and its sections.
export const NetworkLayout = ({ id }: { id: string }) => {
  const network = networkById(id)!
  // Full header on the network's home; a slim bar on its other pages.
  const atHome = useLocation().pathname.replace(/\/$/, '') === network.path
  return (
    <>
      <header className={atHome ? 'network-header' : 'network-header slim'} style={{ '--network': network.color } as CSSProperties}>
        <div className="network-header-top">
          <NetworkMark network={network} size={atHome ? 36 : 24} />
          <div>
            {atHome ? <h1 className="network-title">{network.name}</h1> : <p className="network-title">{network.name}</p>}
            {atHome && <p className="muted">{network.tagline}</p>}
          </div>
        </div>
        <nav className="network-tabs" aria-label={`Secciones de ${network.name}`}>
          <NavLink to={network.path} end className="network-tab">
            Inicio
          </NavLink>
          {network.links.map((link) => (
            <NavLink key={link.to} to={link.to} className="network-tab">
              {link.label}
            </NavLink>
          ))}
          <NavLink to={`/explorer?network=${network.id}`} className="network-tab network-tab-api">
            <Icon name="terminal" size={15} /> API
          </NavLink>
        </nav>
      </header>
      <Outlet />
    </>
  )
}
