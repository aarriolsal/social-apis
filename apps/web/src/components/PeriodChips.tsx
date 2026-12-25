import { TREND_PERIODS, type TrendPeriod } from '../lib/periods'
import { t } from '../lib/i18n'

// Hoy / Esta semana / Este mes, as chips.
export const PeriodChips = ({ period, onSelect }: { period: TrendPeriod; onSelect: (period: TrendPeriod) => void }) => (
  <div className="chips" role="tablist" aria-label={t('common.period')}>
    {TREND_PERIODS.map((item) => (
      <button
        key={item.id}
        type="button"
        role="tab"
        aria-selected={period === item.id}
        className={period === item.id ? 'chip active' : 'chip'}
        onClick={() => onSelect(item.id)}
      >
        {item.label}
      </button>
    ))}
  </div>
)
