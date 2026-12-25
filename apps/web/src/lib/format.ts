import { language, t } from './i18n'

// In the app's language (it doesn't change without reloading: see i18n.ts).
const locale = language()
const compact = new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 })
const full = new Intl.NumberFormat(locale)
const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short' })

export const formatCount = (value: number) => compact.format(value)
export const formatFullCount = (value: number) => full.format(value)
export const formatDate = (iso: string) => dateFormat.format(new Date(iso))

const dayFormat = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' })
// Just the day, short («3 dic», «Dec 3»).
export const formatDay = (iso: string) => dayFormat.format(new Date(iso))

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['week', 7 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
]

// `seconds`: under a minute, in seconds («hace 35 s») instead of «ahora» (heartbeats, where
// half a minute matters).
export const formatRelative = (iso: string, { seconds: inSeconds = false } = {}) => {
  const seconds = (new Date(iso).getTime() - Date.now()) / 1000
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit)
  }
  if (inSeconds && Math.abs(seconds) >= 5) return relative.format(Math.round(seconds), 'second')
  return t('format.now')
}

// An address without its scheme, «www.» and the last slash: what a link without a title shows.
export const linkLabel = (url: string) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')

// A video's length as a player shows it (1:05).
export const formatClock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}`

const BYTE_UNITS = ['byte', 'kilobyte', 'megabyte', 'gigabyte', 'terabyte'] as const
// A size in bytes, in the biggest unit under 1024 of it («12,3 MB»).
export const formatBytes = (bytes: number) => {
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < BYTE_UNITS.length - 1) {
    value /= 1024
    unit++
  }
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: BYTE_UNITS[unit],
    unitDisplay: 'short',
    maximumFractionDigits: unit ? 1 : 0,
  }).format(value)
}
