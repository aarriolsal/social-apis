import { Link, useSearchParams } from 'react-router'
import { homeTabs } from '../lib/homeTabs'

// The home page's tabs in the top bar, like a network's (once something is followed).
export const HomeTabsBar = () => {
  const [params] = useSearchParams()
  const tabs = homeTabs(true)
  const current = tabs.find((tab) => tab.id === params.get('tab'))?.id ?? tabs[0].id
  return (
    <nav className="network-bar" aria-label="Inicio">
      {tabs.map((tab, index) => (
        <Link
          key={tab.id}
          to={index === 0 ? '/' : `/?tab=${tab.id}`}
          replace
          className={tab.id === current ? 'network-tab active' : 'network-tab'}
          aria-current={tab.id === current ? 'page' : undefined}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  )
}
