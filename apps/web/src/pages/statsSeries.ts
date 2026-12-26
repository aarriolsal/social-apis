// How the statistics charts name and colour the networks, and lay out their days.
import { seriesColor } from '../lib/charts'
import { networkById, visibleNetworks } from '../networks/registry'

// Each network keeps its colour (its place among all networks), whatever is shown.
export const networkColor = (id: string) =>
  seriesColor(
    Math.max(
      0,
      visibleNetworks().findIndex((network) => network.id === id),
    ),
  )
export const networkName = (id: string) => networkById(id)?.name ?? id

// Rows of a chart by day: { day, <key>: value… }, with every day of the period (zeros too).
export const byDay = (
  days: string[],
  values: { day: string; key: string; value: number }[],
  keys: string[],
): Record<string, string | number>[] =>
  days.map((day) => ({
    day,
    ...Object.fromEntries(keys.map((key) => [key, values.find((item) => item.day === day && item.key === key)?.value ?? 0])),
  }))
