import type { Tab } from './useTab'
import { t } from './i18n'

// The periods of «Tendencias»: what was trending today, this week or this month.
export type TrendPeriod = 'day' | 'week' | 'month'

export const TREND_PERIODS: Tab<TrendPeriod>[] = [
  { id: 'day', label: t('periods.day') },
  { id: 'week', label: t('periods.week') },
  { id: 'month', label: t('periods.month') },
]

const DAYS: Record<TrendPeriod, number> = { day: 1, week: 7, month: 30 }

// The first day (YYYY-MM-DD) a post can be from to count in the period.
export const periodStart = (period: TrendPeriod, now = Date.now()) =>
  new Date(now - DAYS[period] * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
