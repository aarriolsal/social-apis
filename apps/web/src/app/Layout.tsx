import { useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { useAccounts } from '../lib/accounts'
import { formatCount } from '../lib/format'
import { t } from '../lib/i18n'
import { setPreference, usePreferences } from '../lib/preferences'
import { useUnread } from '../lib/unread'
import { may, mayAdminister } from '../lib/access'
import { roleName, useCurrentUser } from '../lib/user'
import { globalSearchSource, networkSearch } from '../networks/globalSource'
import { NETWORKS, networkOfPath, UPCOMING } from '../networks'
import { Icon } from '../components/Icons'
import type { IconName } from '../lib/icons'
import { NetworkMark } from '../components/NetworkMark'
import { useFollowsAnything } from '../networks/homeTabs'
import { HomeTabsBar } from './HomeTabs'
import { NetworkTabs } from './NetworkLayout'
import { SmartSearch } from '../components/SmartSearch'
import { ReauthDialog } from '../components/ReauthDialog'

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
    <small className="nav-badge unread" title={t('layout.unread', { count: unread.total })}>
      {formatCount(unread.total)}
    </small>
  )
}

// Connected accounts, as a small count next to «Perfil».
const AccountsBadge = () => {
  const accounts = useAccounts()
  if (!accounts) return null
  const connected = accounts.filter((account) => account.status === 'ok').length
  const expired = accounts.some((account) => account.status === 'expired')
  if (!connected && !expired) return null
  return (
    <small
      className={expired ? 'nav-badge warning' : 'nav-badge'}
      title={expired ? t('layout.expiredSession') : t('layout.connectedAccounts')}
    >
      {expired ? '!' : connected}
    </small>
  )
}

// The administration, for administrators: at the foot of the menu, under their profile.
const AdminLink = () => (
  <NavLink to="/admin" className="nav-item" title={t('layout.admin')}>
    <Icon name="shield" size={18} />
    <span>{t('layout.admin')}</span>
  </NavLink>
)

// Who is using the app, at the foot of the menu: it opens their profile (accounts, what
// they follow, history).
const UserCard = () => {
  const user = useCurrentUser()
  return (
    <NavLink
      to="/perfil"
      className="nav-item user-card"
      title={t('layout.userCard', { name: user.name, username: user.username, role: roleName(user.role, user.role_name).toLowerCase() })}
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

// The app's own pages, each for whoever may see it.
const GeneralLinks = () => (
  <nav className="nav-group" aria-label={t('layout.general')}>
    <p className="nav-title">{t('layout.general')}</p>
    <MainLink to="/" end icon="home" label={t('layout.home')} badge={<UnreadBadge />} />
    {may('stats.view') && <MainLink to="/estadisticas" icon="chart" label={t('layout.stats')} />}
    {may('archive.view') && <MainLink to="/archivo" icon="clock" label={t('layout.archive')} />}
    {may('collect.view') && <MainLink to="/recoleccion" icon="refresh" label={t('layout.collect')} />}
    {may('explorer.view') && <MainLink to="/explorer" icon="terminal" label={t('layout.explorer')} />}
  </nav>
)

// The networks, and those on their way: not links yet, folded so they don't push the rest down.
const NetworkLinks = () => (
  <>
    <nav className="nav-group" aria-label={t('layout.networks')}>
      <p className="nav-title">{t('layout.networks')}</p>
      {NETWORKS.map((network) => (
        <NavLink
          key={network.id}
          to={network.path}
          className="nav-item nav-network"
          title={network.name}
          style={{ '--network': network.color }}
        >
          <NetworkMark network={network} />
          <span>{network.name}</span>
        </NavLink>
      ))}
    </nav>

    <details className="nav-group nav-upcoming">
      <summary className="nav-title">{t('layout.upcoming', { count: UPCOMING.length })}</summary>
      {UPCOMING.map((network) => (
        <span
          key={network.id}
          className="nav-item nav-network upcoming"
          title={t('layout.upcomingNetwork', { name: network.name })}
          aria-disabled="true"
        >
          <NetworkMark network={network} />
          <span>{network.name}</span>
        </span>
      ))}
    </details>
  </>
)

// Who is using the app, the administration and folding the menu (icons only).
const SidebarFooter = ({ collapsed }: { collapsed: boolean }) => {
  const toggleCollapsed = () => setPreference('sidebar', collapsed ? 'expanded' : 'collapsed')
  return (
    <nav className="nav-group sidebar-footer" aria-label={t('layout.app')}>
      <UserCard />
      {mayAdminister() && <AdminLink />}
      <button
        type="button"
        className="nav-item collapse-button"
        onClick={toggleCollapsed}
        aria-expanded={!collapsed}
        title={collapsed ? t('layout.expand') : t('layout.collapse')}
      >
        <Icon name="sidebar" size={18} />
        <span>{collapsed ? t('layout.expand') : t('layout.collapse')}</span>
      </button>
    </nav>
  )
}

// The bar on top: the menu button, a network's (or home's) tabs and the search. Once
// something is followed, the home page works like a network's; until then it has its own
// big search box, and the bar only the name. Inside a network it searches that network;
// elsewhere, all of them.
const Topbar = ({ current, homeTabs, onMenu }: { current: ReturnType<typeof networkOfPath>; homeTabs: boolean; onMenu: () => void }) => {
  const { pathname } = useLocation()
  const showSearch = pathname !== '/' || homeTabs
  const search = current ? networkSearch(current) : globalSearchSource()
  return (
    <header className={showSearch ? (current || homeTabs ? 'topbar with-tabs' : 'topbar') : 'topbar bare'}>
      <button type="button" className="icon-button menu-button" aria-label={t('layout.openMenu')} onClick={onMenu}>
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
  )
}

export const Layout = () => {
  const { pathname } = useLocation()
  // The menu stays open only on the page where it was opened: navigating closes it.
  const [openAt, setOpenAt] = useState<string | null>(null)
  const menuOpen = openAt === pathname
  const setMenuOpen = (open: boolean) => setOpenAt(open ? pathname : null)
  // Collapsed (icons only) or not: one of the user's preferences.
  const collapsed = usePreferences().sidebar === 'collapsed'
  const current = networkOfPath(pathname)
  // Once something is followed, the home page works like a network's: tabs and search on top.
  // Until then it has its own big search box.
  const atHome = pathname === '/'
  const followsAnything = useFollowsAnything()
  const homeTabs = atHome && followsAnything

  return (
    <div className={collapsed ? 'app collapsed' : 'app'} style={current ? { '--network': current.color } : undefined}>
      <aside className={menuOpen ? 'sidebar open' : 'sidebar'} aria-label={t('layout.menu')}>
        <div className="sidebar-head">
          <Link to="/" className="brand" title="Social APIs">
            <span className="brand-mark">S</span>
            <span>Social APIs</span>
          </Link>
        </div>

        <GeneralLinks />
        <NetworkLinks />
        <SidebarFooter collapsed={collapsed} />
      </aside>
      {menuOpen && (
        <button type="button" className="sidebar-backdrop" aria-label={t('layout.closeMenu')} onClick={() => setMenuOpen(false)} />
      )}

      <div className="content">
        <Topbar current={current} homeTabs={homeTabs} onMenu={() => setMenuOpen(true)} />
        <main className="page">
          <Outlet />
          <ReauthDialog />
        </main>
      </div>
    </div>
  )
}
