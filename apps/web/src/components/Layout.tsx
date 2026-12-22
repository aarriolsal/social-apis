import { useState, type CSSProperties } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import type { AccountStatus } from '@social-apis/browser/api-types'
import { ACCOUNTS_PATH, apiSend, invalidate, useApi } from '../lib/api'
import { GLOBAL_SEARCH } from '../lib/globalSource'
import { NETWORKS, networkOfPath } from '../networks'
import { Icon, type IconName } from './Icons'
import { NetworkMark } from './NetworkMark'
import { SmartSearch } from './SmartSearch'

const MainLink = ({ to, icon, label, end = false }: { to: string; icon: IconName; label: string; end?: boolean }) => (
  <NavLink to={to} end={end} className="nav-item">
    <Icon name={icon} size={18} />
    <span>{label}</span>
  </NavLink>
)

const logout = async () => {
  await apiSend('POST', '/api/auth/logout').catch(() => {})
  invalidate()
  window.location.assign('/')
}

// Connected accounts, as a small count next to "Cuentas".
const AccountsBadge = () => {
  const accounts = useApi<{ accounts: AccountStatus[] }>(ACCOUNTS_PATH)
  if (accounts.status !== 'success') return null
  const connected = accounts.data.accounts.filter((account) => account.status === 'ok').length
  const expired = accounts.data.accounts.some((account) => account.status === 'expired')
  if (!connected && !expired) return null
  return (
    <small className={expired ? 'nav-badge warning' : 'nav-badge'} title={expired ? 'Hay una sesión caducada' : 'Cuentas conectadas'}>
      {expired ? '!' : connected}
    </small>
  )
}

export const Layout = () => {
  const { pathname } = useLocation()
  // The menu stays open only on the page where it was opened: navigating closes it.
  const [openAt, setOpenAt] = useState<string | null>(null)
  const menuOpen = openAt === pathname
  const setMenuOpen = (open: boolean) => setOpenAt(open ? pathname : null)
  const current = networkOfPath(pathname)
  // The home page has its own big search box.
  const showSearch = pathname !== '/'

  return (
    <div className="app" style={current ? ({ '--network': current.color } as CSSProperties) : undefined}>
      <aside className={menuOpen ? 'sidebar open' : 'sidebar'} aria-label="Menú">
        <Link to="/" className="brand">
          <span className="brand-mark">S</span> Social APIs
        </Link>

        <nav className="nav-group" aria-label="General">
          <MainLink to="/" end icon="home" label="Inicio" />
          <MainLink to="/search" icon="search" label="Buscar" />
          <MainLink to="/explorer" icon="terminal" label="Explorador de API" />
        </nav>

        <nav className="nav-group" aria-label="Redes">
          <p className="nav-title">Redes</p>
          {NETWORKS.filter((network) => network.enabled).map((network) => {
            const active = current?.id === network.id
            return (
              <div key={network.id} className={active ? 'nav-network active' : 'nav-network'} style={{ '--network': network.color } as CSSProperties}>
                <NavLink to={network.path} className="nav-item">
                  <NetworkMark network={network} />
                  <span>{network.name}</span>
                </NavLink>
                {active && (
                  <div className="nav-sub">
                    <NavLink to={network.path} end className="nav-subitem">
                      Inicio
                    </NavLink>
                    {network.links.map((link) => (
                      <NavLink key={link.to} to={link.to} className="nav-subitem">
                        {link.label}
                      </NavLink>
                    ))}
                    <NavLink to={`/explorer?network=${network.id}`} className="nav-subitem">
                      API
                    </NavLink>
                  </div>
                )}
              </div>
            )
          })}
        </nav>

        <nav className="nav-group sidebar-footer" aria-label="Aplicación">
          <NavLink to="/accounts" className="nav-item">
            <Icon name="user" size={18} />
            <span>Cuentas</span>
            <AccountsBadge />
          </NavLink>
          <button type="button" className="nav-item nav-button" onClick={logout}>
            <Icon name="logout" size={18} />
            <span>Cerrar sesión</span>
          </button>
        </nav>
      </aside>
      {menuOpen && <button type="button" className="sidebar-backdrop" aria-label="Cerrar menú" onClick={() => setMenuOpen(false)} />}

      <div className="content">
        <header className={showSearch ? 'topbar' : 'topbar bare'}>
          <button type="button" className="icon-button menu-button" aria-label="Abrir menú" onClick={() => setMenuOpen(true)}>
            <Icon name="menu" size={20} />
          </button>
          {showSearch ? (
            <SmartSearch source={GLOBAL_SEARCH} />
          ) : (
            <Link to="/" className="topbar-brand">
              Social APIs
            </Link>
          )}
        </header>
        <main className="page">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
