import { Fragment, useState, type ReactNode } from 'react'
import { MultiSelect, SingleSelect } from './Choice'
import { Dialog } from './Dialog'
import { Icon } from './Icons'
import { t } from '../lib/i18n'

// A group of filter options: a country, a category, the topics trending now…
export type FilterGroup = {
  id: string
  label: string
  // Several at once, or one.
  multiple: boolean
  // Its choices also shown (and removable) next to «Filtrar», e.g. the topics.
  pills?: boolean
  // The option that means «nothing chosen» (e.g. «Global» for no country): marked then, and
  // pressing it clears the group.
  none?: string
  options: { value: string; label: string }[]
  // Said over the options: what it does, loading, needs an account…
  note?: string
}

// A tab of the dialog: its title and note over `content`. `section`: a heading (e.g. the
// network) shown over the first tab of each section.
export type FilterTab = { id: string; label: string; count: number; note?: string; section?: ReactNode; content: ReactNode }

// A group's options: radio buttons for one, check boxes for several.
export const GroupChoice = ({ group, values, onChange }: { group: FilterGroup; values: string[]; onChange: (values: string[]) => void }) =>
  group.multiple ? (
    <MultiSelect label={group.label} options={group.options} values={values} onChange={onChange} />
  ) : (
    <SingleSelect
      label={group.label}
      options={group.options}
      value={values[0] ?? null}
      none={group.none ?? t('filters.any')}
      onChange={(value) => onChange(value ? [value] : [])}
    />
  )

// «Filtrar», with how many filters are in use.
export const FilterButton = ({ count, onClick }: { count: number; onClick: () => void }) => (
  <button
    type="button"
    className={count ? 'secondary-button trend-filter-button active' : 'secondary-button trend-filter-button'}
    onClick={onClick}
  >
    <Icon name="sliders" size={16} /> {t('filters.filter')}
    {count > 0 && <span className="archive-filter-count">{count}</span>}
  </button>
)

// A choice in use, next to «Filtrar»: pressing it removes it.
export const FilterPill = ({ children, onRemove }: { children: ReactNode; onRemove: () => void }) => (
  <li>
    <button type="button" className="filter-pill active" title={t('common.remove')} onClick={onRemove}>
      {children}
      <Icon name="close" size={12} />
    </button>
  </li>
)

// The choices in use of the groups that ask for pills (the topics), each removable.
// `valuesOf`: a group's chosen values; `mark`: shown before each (its network).
export const GroupPills = ({
  groups,
  valuesOf,
  onChange,
  mark,
}: {
  groups: FilterGroup[]
  valuesOf: (group: FilterGroup) => string[]
  onChange: (group: FilterGroup, values: string[]) => void
  mark?: ReactNode
}) => (
  <>
    {groups
      .filter((group) => group.pills)
      .flatMap((group) =>
        valuesOf(group).map((value) => (
          <FilterPill
            key={`${group.id}:${value}`}
            onRemove={() =>
              onChange(
                group,
                valuesOf(group).filter((item) => item !== value),
              )
            }
          >
            {mark}
            {group.options.find((option) => option.value === value)?.label ?? value}
          </FilterPill>
        )),
      )}
  </>
)

// The filters' dialog: tabs on the left, the chosen tab's options on the right (on a phone,
// the tabs on top). A fixed size, so changing tab doesn't make it jump.
export const FilterTabsDialog = ({
  open,
  onClose,
  title,
  done,
  tabs,
  onClear,
}: {
  open: boolean
  onClose: () => void
  title: string
  // The button that closes it, e.g. «Ver tendencias».
  done: string
  tabs: FilterTab[]
  onClear: () => void
}) => {
  const [current, setCurrent] = useState<string | null>(null)
  const tab = tabs.find((item) => item.id === current) ?? tabs[0]
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      size="wide"
      flush
      footer={
        <>
          <button type="button" className="secondary-button" onClick={onClear}>
            {t('filters.clear')}
          </button>
          <button type="button" className="primary-button" onClick={onClose}>
            {done}
          </button>
        </>
      }
    >
      <div className="filter-tabs">
        <nav className="filter-tabs-nav" aria-label={t('filters.label')}>
          {tabs.map((item) => (
            <Fragment key={item.id}>
              {item.section && <span className="filter-tabs-network">{item.section}</span>}
              <button
                type="button"
                className={item.id === tab?.id ? 'filter-tab active' : 'filter-tab'}
                aria-current={item.id === tab?.id}
                onClick={() => setCurrent(item.id)}
              >
                {item.label}
                {item.count > 0 && <span className="filter-tab-count">{item.count}</span>}
              </button>
            </Fragment>
          ))}
        </nav>
        {tab && (
          <section className="filter-tabs-panel" key={tab.id}>
            <h3>{tab.label}</h3>
            {tab.note && <p className="muted filter-tabs-note">{tab.note}</p>}
            {tab.content}
          </section>
        )}
      </div>
    </Dialog>
  )
}
