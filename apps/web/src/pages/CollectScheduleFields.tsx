// The fields of a new collection: choosing among some options, what its collector asks for and
// how often it runs.
import type { ReactNode } from 'react'
import { INTERVALS, type Collector } from '../lib/collect'
import { t } from '../lib/i18n'
import { serverText } from '../lib/serverText'

// One choice among some (a network, what to collect).
export const Options = ({
  title,
  items,
  active,
  onPick,
}: {
  title: string
  items: { id: string; label: ReactNode }[]
  active: string | undefined
  onPick: (id: string) => void
}) => (
  <section className="filter-panel-section">
    <h3>{title}</h3>
    <div className="filter-options">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          className={item.id === active ? 'filter-option active' : 'filter-option'}
          onClick={() => onPick(item.id)}
        >
          {item.label}
        </button>
      ))}
    </div>
  </section>
)

// What a collector asks for (a query, a country…): a choice or a text.
export const ParamFields = ({
  collector,
  valueOf,
  onChange,
}: {
  collector: Collector
  valueOf: (name: string) => string
  onChange: (name: string, value: string) => void
}) =>
  collector.params.length > 0 && (
    <section className="filter-panel-section collect-fields">
      {collector.params.map((param) => (
        <label key={param.name} className="collect-field">
          <span>{serverText(param.label)}</span>
          {param.options ? (
            <select value={valueOf(param.name)} onChange={(event) => onChange(param.name, event.target.value)}>
              {param.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {serverText(option.label)}
                </option>
              ))}
            </select>
          ) : (
            <input
              value={valueOf(param.name)}
              placeholder={param.placeholder && serverText(param.placeholder)}
              required
              maxLength={100}
              onChange={(event) => onChange(param.name, event.target.value)}
            />
          )}
        </label>
      ))}
    </section>
  )

// How often it runs.
export const IntervalPicker = ({ value, onChange }: { value: number; onChange: (minutes: number) => void }) => (
  <section className="filter-panel-section">
    <h3>{t('collectPage.every')}</h3>
    <div className="segmented" role="tablist" aria-label={t('collectPage.every')}>
      {INTERVALS.map((item) => (
        <button
          key={item.minutes}
          type="button"
          role="tab"
          aria-selected={value === item.minutes}
          className={value === item.minutes ? 'active' : undefined}
          onClick={() => onChange(item.minutes)}
        >
          {item.label}
        </button>
      ))}
    </div>
  </section>
)
