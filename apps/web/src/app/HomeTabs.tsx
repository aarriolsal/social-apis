import { Link, useSearchParams } from 'react-router'
import { formatCount } from '../lib/format'
import { t } from '../lib/i18n'
import { useUnread } from '../lib/unread'
import { homeTabs } from '../networks/homeTabs'

// The home page's tabs in the top bar, like a network's (once something is followed).
export const HomeTabsBar = () => {
  const [params] = useSearchParams()
  const tabs = homeTabs(true)
  const current = tabs.find((tab) => tab.id === params.get('tab'))?.id ?? tabs[0].id
  const unread = useUnread()
  return (
    <nav className="network-bar" aria-label={t('layout.home')}>
      {tabs.map((tab, index) => (
        <Link
          key={tab.id}
          to={index === 0 ? '/' : `/?tab=${tab.id}`}
          replace
          className={tab.id === current ? 'network-tab active' : 'network-tab'}
          aria-current={tab.id === current ? 'page' : undefined}
          // Any tab, the current one too, goes back to the top (smoothly if it's the same page).
          onClick={() => window.scrollTo({ top: 0, behavior: tab.id === current ? 'smooth' : 'instant' })}
        >
          {tab.label}
          {tab.id === 'following' && unread?.total ? (
            <small className="tab-badge" title={t('layout.unreadShort')}>
              {formatCount(unread.total)}
            </small>
          ) : null}
        </Link>
      ))}
    </nav>
  )
}
