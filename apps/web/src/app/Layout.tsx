import { useState, type CSSProperties, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { useAccounts } from '../lib/accounts'
import { formatCount } from '../lib/format'
import { language, LANGUAGES, setLanguage, t } from '../lib/i18n'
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
    <small className="nav-badge unread" title={t('layout.unread', { count: unread.total })}>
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
    <small
      className={expired ? 'nav-badge warning' : 'nav-badge'}
      title={expired ? t('layout.expiredSession') : t('layout.connectedAccounts')}
    >
      {expired ? '!' : connected}
    </small>
  )
}

// The app's language: the other one on a click (the page reloads in it).
const LanguageButton = () => {
  const current = LANGUAGES.find((item) => item.id === language()) ?? LANGUAGES[0]
  const next = LANGUAGES.find((item) => item.id !== current.id) ?? LANGUAGES[0]
  return (
    <button
      type="button"
      className="nav-item nav-button"
      onClick={() => setLanguage(next.id)}
      title={t('language.change', { name: next.label })}
    >
      <Icon name="globe" size={18} />
      <span>
        {t('language.label')}: {current.label}
      </span>
    </button>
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
      title={t('layout.userCard', { name: user.name, username: user.username, role: ROLE_LABEL[user.role].toLowerCase() })}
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
      <aside className={menuOpen ? 'sidebar open' : 'sidebar'} aria-label={t('layout.menu')}>
        <div className="sidebar-head">
          <Link to="/" className="brand" title="Social APIs">
            <span className="brand-mark">S</span>
            <span>Social APIs</span>
          </Link>
        </div>

        <nav className="nav-group" aria-label={t('layout.general')}>
          <p className="nav-title">{t('layout.general')}</p>
          <MainLink to="/" end icon="home" label={t('layout.home')} badge={<UnreadBadge />} />
          <MainLink to="/estadisticas" icon="chart" label={t('layout.stats')} />
          <MainLink to="/archivo" icon="clock" label={t('layout.archive')} />
          <MainLink to="/recoleccion" icon="refresh" label={t('layout.collect')} />
          <MainLink to="/explorer" icon="terminal" label={t('layout.explorer')} />
        </nav>

        <nav className="nav-group" aria-label={t('layout.networks')}>
          <p className="nav-title">{t('layout.networks')}</p>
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

        <nav className="nav-group sidebar-footer" aria-label={t('layout.app')}>
          <UserCard />
          <LanguageButton />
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
      </aside>
      {menuOpen && (
        <button type="button" className="sidebar-backdrop" aria-label={t('layout.closeMenu')} onClick={() => setMenuOpen(false)} />
      )}

      <div className="content">
        <header className={showSearch ? (current || homeTabs ? 'topbar with-tabs' : 'topbar') : 'topbar bare'}>
          <button type="button" className="icon-button menu-button" aria-label={t('layout.openMenu')} onClick={() => setMenuOpen(true)}>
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
