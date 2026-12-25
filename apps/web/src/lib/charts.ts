import { language } from './i18n'
// What the charts share: their colours (CSS variables, light and dark in base.css), how
// days and numbers read on them and the shape of their table view.

// The categorical colours, in their fixed order (never cycled: past 8, fold into «Otros»).
export const SERIES_COLORS = Array.from({ length: 8 }, (_, index) => `var(--series-${index + 1})`)

// A series' colour by its place in a fixed list (the same entity, the same colour, always).
export const seriesColor = (index: number) => SERIES_COLORS[index % SERIES_COLORS.length]

const shortDay = new Intl.DateTimeFormat(language(), { day: 'numeric', month: 'short', timeZone: 'UTC' })
const longDay = new Intl.DateTimeFormat(language(), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })

// «2026-12-24» as «24 dic» (axis) or «jueves, 24 de diciembre» (tooltip).
export const formatDay = (day: string) => shortDay.format(new Date(`${day}T00:00:00Z`))
export const formatLongDay = (day: string) => longDay.format(new Date(`${day}T00:00:00Z`))

const compact = new Intl.NumberFormat(language(), { notation: 'compact', maximumFractionDigits: 1 })
const full = new Intl.NumberFormat(language())

// Axis ticks: in full under 10.000, compact from there.
export const formatTick = (value: number) => (Math.abs(value) < 10_000 ? full.format(value) : compact.format(value))
export const formatValue = (value: number) => full.format(value)

// The same data as a table (every chart has one: nothing is only in the colours or the tooltip).
export type ChartTable = { columns: string[]; rows: (string | number)[][] }

// One series of a chart: its key in the data, its name and colour.
export type Series = { key: string; name: string; color: string }

// The viewer's time zone, for days and hours.
export const viewerTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
