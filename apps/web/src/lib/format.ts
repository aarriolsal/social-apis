const compact = new Intl.NumberFormat('es', { notation: 'compact', maximumFractionDigits: 1 })
const full = new Intl.NumberFormat('es')
const relative = new Intl.RelativeTimeFormat('es', { numeric: 'auto' })
const dateFormat = new Intl.DateTimeFormat('es', { dateStyle: 'long', timeStyle: 'short' })

export const formatCount = (value: number) => compact.format(value)
export const formatFullCount = (value: number) => full.format(value)
export const formatDate = (iso: string) => dateFormat.format(new Date(iso))

const dayFormat = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' })
// Just the day, short («3 dic»).
export const formatDay = (iso: string) => dayFormat.format(new Date(iso))

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['week', 7 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
]

export const formatRelative = (iso: string) => {
  const seconds = (new Date(iso).getTime() - Date.now()) / 1000
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit)
  }
  return 'ahora'
}

// An address without its scheme, «www.» and the last slash: what a link without a title shows.
export const linkLabel = (url: string) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')

// A video's length as a player shows it (1:05).
export const formatClock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}`
