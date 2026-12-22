import { useState, type CSSProperties } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import type { AccountStatus } from '@social-apis/browser/api-types'
import { ACCOUNTS_PATH, apiSend, invalidate, useApi } from '../lib/api'
import { GLOBAL_SEARCH, networkSearch } from '../lib/globalSource'
import { isNetworkTab, NETWORKS, networkOfPath } from '../networks'
import { Icon, type IconName } from './Icons'
import { NetworkMark } from './NetworkMark'
import { useFollowsAnything, useFollowsIn } from '../lib/homeTabs'
import { HomeTabsBar } from './HomeTabs'
import { NetworkTabs } from './NetworkLayout'
import { SmartSearch } from './SmartSearch'

const MainLink = ({ to, icon, label, end = false }: { to: string; icon: IconName; label: string; end?: boolean }) => (
  <NavLink to={to} end={end} className="nav-item" title={label}>
    <Icon name={icon} size={18} />
    <span>{label}</span>
  </NavLink>
)

// Collapsed (icons only) or not, remembered in this browser.
const COLLAPSED_KEY = 'social-apis:sidebar-collapsed'
const readCollapsed = () => {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === '1'
  } catch {
    return false
  }
}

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
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const toggleCollapsed = () => {
    const next = !collapsed
    setCollapsed(next)
    try {
      localStorage.setItem(COLLAPSED_KEY, next ? '1' : '0')
    } catch {
      // Private mode: it just isn't remembered.
    }
  }
  const current = networkOfPath(pathname)
  // Once something is followed, the home page works like a network's: tabs and search on top.
  // Until then it has its own big search box.
  const atHome = pathname === '/'
  const followsAnything = useFollowsAnything()
  const homeTabs = atHome && followsAnything
  // A network's tab pages do the same with what is followed in that network.
  const followsHere = useFollowsIn(current?.id)
  const networkHero = Boolean(current && !followsHere && isNetworkTab(current, pathname))
  const showSearch = (!atHome || homeTabs) && !networkHero
  // Inside a network, it searches that network; elsewhere, all of them.
  const search = (current && networkSearch(current.id)) || GLOBAL_SEARCH

  return (
    <div className={collapsed ? 'app collapsed' : 'app'} style={current ? ({ '--network': current.color } as CSSProperties) : undefined}>
      <aside className={menuOpen ? 'sidebar open' : 'sidebar'} aria-label="Menú">
        <div className="sidebar-head">
          <Link to="/" className="brand" title="Social APIs">
            <span className="brand-mark">S</span>
            <span>Social APIs</span>
          </Link>
          <button
            type="button"
            className="icon-button collapse-button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? 'Desplegar menú' : 'Plegar menú'}
            title={collapsed ? 'Desplegar menú' : 'Plegar menú'}
          >
            <Icon name="chevron" size={16} />
          </button>
        </div>

        <nav className="nav-group" aria-label="General">
          <MainLink to="/" end icon="home" label="Inicio" />
          <MainLink to="/explorer" icon="terminal" label="Explorador de API" />
        </nav>

        <nav className="nav-group" aria-label="Redes">
          <p className="nav-title">Redes</p>
          {NETWORKS.filter((network) => network.enabled).map((network) => (
            <NavLink
              key={network.id}
              to={network.path}
              className="nav-item nav-network"
              title={network.name}
              style={{ '--network': network.color } as CSSProperties}
            >
              <NetworkMark network={network} />
              <span>{network.name}</span>
            </NavLink>
          ))}
        </nav>

        <nav className="nav-group sidebar-footer" aria-label="Aplicación">
          <NavLink to="/accounts" className="nav-item" title="Cuentas">
            <Icon name="user" size={18} />
            <span>Cuentas</span>
            <AccountsBadge />
          </NavLink>
          <button type="button" className="nav-item nav-button" onClick={logout} title="Cerrar sesión">
            <Icon name="logout" size={18} />
            <span>Cerrar sesión</span>
          </button>
        </nav>
      </aside>
      {menuOpen && <button type="button" className="sidebar-backdrop" aria-label="Cerrar menú" onClick={() => setMenuOpen(false)} />}

      <div className="content">
        <header className={showSearch ? (current || homeTabs ? 'topbar with-tabs' : 'topbar') : 'topbar bare'}>
          <button type="button" className="icon-button menu-button" aria-label="Abrir menú" onClick={() => setMenuOpen(true)}>
            <Icon name="menu" size={20} />
          </button>
          {current && !networkHero && <NetworkTabs network={current} />}
          {homeTabs && <HomeTabsBar />}
          {showSearch ? (
            <SmartSearch key={current?.id ?? 'all'} source={search} />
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
