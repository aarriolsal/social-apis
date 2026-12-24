import type { Tab } from '../lib/useTab'

// `sticky`: they stay under the top bar while the page scrolls.
export function Tabs<T extends string>({
  tabs,
  current,
  onSelect,
  sticky = false,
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
        </button>
      ))}
    </div>
  )
}
