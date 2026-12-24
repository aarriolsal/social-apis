import { useState, type CSSProperties, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { useAccounts } from '../lib/accounts'
import { formatCount } from '../lib/format'
import { useUnread } from '../lib/unread'
import { ROLE_LABEL, useCurrentUser } from '../lib/user'
import { globalSearchSource, networkSearch } from './globalSource'
import { NETWORKS, networkOfPath, UPCOMING } from '../networks'
import { Icon, type IconName } from '../components/Icons'
import { NetworkMark } from '../components/NetworkMark'
import { useFollowsAnything } from './homeTabs'
import { HomeTabsBar } from './HomeTabs'
import { NetworkTabs } from './NetworkLayout'
import { SmartSearch } from '../components/SmartSearch'

const MainLink = ({
  to,
  icon,
  label,
  end = false,
  badge,
}: {
  to: string
  icon: IconName
  label: string
  end?: boolean
  badge?: ReactNode
}) => (
  <NavLink to={to} end={end} className="nav-item" title={label}>
    <Icon name={icon} size={18} />
    <span>{label}</span>
    {badge}
  </NavLink>
)

// What the followed items published since last seen, as a count next to «Inicio».
const UnreadBadge = () => {
  const unread = useUnread()
  if (!unread?.total) return null
  return (
    <small className="nav-badge unread" title={`${unread.total} publicaciones nuevas de lo que sigues`}>
      {formatCount(unread.total)}
    </small>
  )
}

// Collapsed (icons only) or not, remembered in this browser.
const COLLAPSED_KEY = 'social-apis:sidebar-collapsed'
const readCollapsed = () => {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === '1'
  } catch {
    return false
  }
}

// Connected accounts, as a small count next to «Perfil».
const AccountsBadge = () => {
  const accounts = useAccounts()
  if (!accounts) return null
  const connected = accounts.filter((account) => account.status === 'ok').length
  const expired = accounts.some((account) => account.status === 'expired')
  if (!connected && !expired) return null
  return (
    <small className={expired ? 'nav-badge warning' : 'nav-badge'} title={expired ? 'Hay una sesión caducada' : 'Cuentas conectadas'}>
      {expired ? '!' : connected}
    </small>
  )
}

// Who is using the app, at the foot of the menu: it opens their profile (accounts, what
// they follow, history).
const UserCard = () => {
  const user = useCurrentUser()
  return (
    <NavLink
      to="/perfil"
      className="nav-item user-card"
      title={`${user.name} (@${user.username}, ${ROLE_LABEL[user.role].toLowerCase()}): cuentas, seguidos e historial`}
    >
      <span className="user-avatar" aria-hidden="true">
        {user.name.slice(0, 1).toUpperCase()}
      </span>
      <span className="user-text">
        <strong>{user.name}</strong>
        <small>@{user.username}</small>
      </span>
      <AccountsBadge />
    </NavLink>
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
  const showSearch = !atHome || homeTabs
  // Inside a network, it searches that network; elsewhere, all of them.
  const search = current ? networkSearch(current) : globalSearchSource()

  return (
    <div className={collapsed ? 'app collapsed' : 'app'} style={current ? ({ '--network': current.color } as CSSProperties) : undefined}>
      <aside className={menuOpen ? 'sidebar open' : 'sidebar'} aria-label="Menú">
        <div className="sidebar-head">
          <Link to="/" className="brand" title="Social APIs">
            <span className="brand-mark">S</span>
            <span>Social APIs</span>
          </Link>
        </div>

        <nav className="nav-group" aria-label="General">
          <p className="nav-title">General</p>
          <MainLink to="/" end icon="home" label="Inicio" badge={<UnreadBadge />} />
          <MainLink to="/estadisticas" icon="chart" label="Estadísticas" />
          <MainLink to="/archivo" icon="clock" label="Archivo" />
          <MainLink to="/recoleccion" icon="refresh" label="Recolección" />
          <MainLink to="/explorer" icon="terminal" label="Explorador de API" />
        </nav>

        <nav className="nav-group" aria-label="Redes">
          <p className="nav-title">Redes</p>
          {NETWORKS.map((network) => (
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

        {/* Networks on their way: not links yet, folded so they don't push the rest down. */}
        <details className="nav-group nav-upcoming">
          <summary className="nav-title">Próximamente · {UPCOMING.length}</summary>
          {UPCOMING.map((network) => (
            <span key={network.id} className="nav-item nav-network upcoming" title={`${network.name}: próximamente`} aria-disabled="true">
              <NetworkMark network={network} />
              <span>{network.name}</span>
            </span>
          ))}
        </details>

        <nav className="nav-group sidebar-footer" aria-label="Aplicación">
          <UserCard />
          <button
            type="button"
            className="nav-item collapse-button"
            onClick={toggleCollapsed}
            aria-expanded={!collapsed}
            title={collapsed ? 'Desplegar menú' : 'Plegar menú'}
          >
            <Icon name="sidebar" size={18} />
            <span>{collapsed ? 'Desplegar menú' : 'Plegar menú'}</span>
          </button>
        </nav>
      </aside>
      {menuOpen && <button type="button" className="sidebar-backdrop" aria-label="Cerrar menú" onClick={() => setMenuOpen(false)} />}

      <div className="content">
        <header className={showSearch ? (current || homeTabs ? 'topbar with-tabs' : 'topbar') : 'topbar bare'}>
          <button type="button" className="icon-button menu-button" aria-label="Abrir menú" onClick={() => setMenuOpen(true)}>
            <Icon name="menu" size={20} />
          </button>
          {current && <NetworkTabs network={current} />}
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
