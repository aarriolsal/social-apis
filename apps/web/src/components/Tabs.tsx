import type { Tab } from '../lib/useTab'

// A view's tabs. They stay under the top bar while the page scrolls (as the networks do), unless
// `sticky={false}` (tabs inside a dialog or a box that scrolls on its own).
export function Tabs<T extends string>({
  tabs,
  current,
  onSelect,
  sticky = true,
}: {
  tabs: Tab<T>[]
  current: T
  onSelect: (id: T) => void
  sticky?: boolean
}) {
  return (
    <div className={sticky ? 'tabs sticky-tabs' : 'tabs'} role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={tab.id === current}
          className={tab.id === current ? 'tab active' : 'tab'}
          onClick={() => onSelect(tab.id)}
        >
          {tab.label}
          {tab.count !== undefined && <span className="tab-count">{tab.count}</span>}
        </button>
      ))}
    </div>
  )
}
