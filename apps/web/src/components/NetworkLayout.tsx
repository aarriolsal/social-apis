import type { CSSProperties } from 'react'
import { NavLink, Outlet } from 'react-router'
import { networkById } from '../networks'
import { NetworkMark } from './NetworkMark'

// The bar every page of a network shares: its name (a link to its home) and its other sections.
export const NetworkLayout = ({ id }: { id: string }) => {
  const network = networkById(id)!
  return (
    <>
      <nav className="network-bar" style={{ '--network': network.color } as CSSProperties} aria-label={network.name}>
        <NavLink to={network.path} end className="network-bar-home">
          <NetworkMark network={network} size={24} />
          <span>{network.name}</span>
        </NavLink>
        {network.links.map((link) => (
          <NavLink key={link.to} to={link.to} className="network-tab">
            {link.label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </>
  )
}
