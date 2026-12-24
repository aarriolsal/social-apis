import { TREND_PERIODS, type TrendPeriod } from '../lib/periods'

// Hoy / Esta semana / Este mes, as chips.
export const PeriodChips = ({ period, onSelect }: { period: TrendPeriod; onSelect: (period: TrendPeriod) => void }) => (
  <div className="chips" role="tablist" aria-label="Periodo">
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
