import { useState, type CSSProperties, type ReactNode } from 'react'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatDay, formatLongDay, formatTick, formatValue, type ChartTable, type Series } from '../../lib/charts'
import { t } from '../../lib/i18n'

// The charts of the «Estadísticas» page, on Recharts: thin marks, hairline grid and axes,
// a tooltip on hover and, for every chart, the same data as a table.

const AXIS_TICK = { fill: 'var(--muted)', fontSize: 12 }
const AXIS = { stroke: 'var(--chart-axis)', tick: AXIS_TICK, tickLine: false } as const

type TooltipRow = { dataKey?: unknown; name?: unknown; value?: unknown; color?: string }

// Values first (they're what the reader wants), each with a short line of its series' colour.
const TooltipBox = ({ title, rows }: { title: string; rows: { key: string; name: string; value: number; color: string }[] }) => (
  <div className="chart-tooltip">
    <p className="chart-tooltip-title">{title}</p>
    {rows.map((row) => (
      <p key={row.key} className="chart-tooltip-row">
        <span className="chart-key-line" style={{ '--key': row.color } as CSSProperties} />
        <strong>{formatValue(row.value)}</strong>
        <span>{row.name}</span>
      </p>
    ))}
  </div>
)

const dayTooltip =
  (series: Series[]) =>
  ({ active, payload, label }: { active?: boolean; payload?: readonly TooltipRow[]; label?: unknown }) => {
    if (!active || !payload?.length) return null
    const rows = series
      .map((item) => ({ ...item, value: Number(payload.find((row) => row.dataKey === item.key)?.value ?? 0) }))
      .filter((row) => series.length === 1 || row.value > 0)
    return <TooltipBox title={formatLongDay(String(label))} rows={rows} />
  }

// A chart with its title, what it shows and the switch to see it as a table.
export const ChartCard = ({
  title,
  subtitle,
  table,
  legend,
  wide = false,
  children,
}: {
  title: string
  subtitle?: ReactNode
  table: ChartTable
  legend?: Series[]
  wide?: boolean
  children: ReactNode
}) => {
  const [asTable, setAsTable] = useState(false)
  return (
    <section className={wide ? 'chart-card wide' : 'chart-card'}>
      <header className="chart-card-head">
        <div>
          <h2>{title}</h2>
          {subtitle && <p className="muted">{subtitle}</p>}
        </div>
        <button type="button" className="text-button" aria-pressed={asTable} onClick={() => setAsTable(!asTable)}>
          {asTable ? t('charts.showChart') : t('charts.showTable')}
        </button>
      </header>
      {legend && legend.length > 1 && !asTable && (
        <ul className="chart-legend">
          {legend.map((item) => (
            <li key={item.key}>
              <span className="chart-swatch" style={{ '--key': item.color } as CSSProperties} />
              {item.name}
            </li>
          ))}
        </ul>
      )}
      {asTable ? (
        <div className="table-scroll chart-table">
          <table>
            <thead>
              <tr>
                {table.columns.map((column) => (
                  <th key={column}>{column}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row, index) => (
                <tr key={index}>
                  {row.map((cell, column) => (
                    <td key={column}>{typeof cell === 'number' ? formatValue(cell) : cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        children
      )}
    </section>
  )
}

// Columns per day, one series or stacked (the newest series on top, rounded only there).
export const DayColumns = ({
  data,
  series,
  height = 240,
}: {
  data: Record<string, string | number>[]
  series: Series[]
  height?: number
}) => (
  <div className="chart-plot" style={{ height }}>
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
        <XAxis dataKey="day" tickFormatter={formatDay} {...AXIS} minTickGap={16} />
        <YAxis tickFormatter={formatTick} {...AXIS} axisLine={false} width={48} allowDecimals={false} />
        <Tooltip content={dayTooltip(series)} cursor={{ fill: 'var(--surface-2)' }} />
        {series.map((item, index) => (
          <Bar
            key={item.key}
            dataKey={item.key}
            name={item.name}
            stackId="day"
            fill={item.color}
            maxBarSize={24}
            // The surface between stacked segments: a 2 px gap, not a border.
            stroke="var(--surface)"
            strokeWidth={series.length > 1 ? 1 : 0}
            radius={index === series.length - 1 ? [4, 4, 0, 0] : 0}
            isAnimationActive={false}
          />
        ))}
      </BarChart>
    </ResponsiveContainer>
  </div>
)

// Lines per day (2 px), with the crosshair finding the day.
export const DayLines = ({
  data,
  series,
  height = 240,
}: {
  data: Record<string, string | number>[]
  series: Series[]
  height?: number
}) => (
  <div className="chart-plot" style={{ height }}>
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
        <XAxis dataKey="day" tickFormatter={formatDay} {...AXIS} minTickGap={16} />
        <YAxis tickFormatter={formatTick} {...AXIS} axisLine={false} width={48} allowDecimals={false} />
        <Tooltip content={dayTooltip(series)} cursor={{ stroke: 'var(--chart-axis)' }} />
        {series.map((item) => (
          <Line
            key={item.key}
            dataKey={item.key}
            name={item.name}
            stroke={item.color}
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4, stroke: 'var(--surface)', strokeWidth: 2 }}
            isAnimationActive={false}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  </div>
)

// A small line without axes (small multiples: each with its own scale), its first and last
// values said in text beside it.
export const Sparkline = ({ points, color, label }: { points: { day: string; value: number }[]; color: string; label: string }) => (
  <div className="chart-spark" role="img" aria-label={label}>
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={points} margin={{ top: 6, right: 6, bottom: 6, left: 6 }}>
        <YAxis hide domain={['dataMin', 'dataMax']} />
        <XAxis hide dataKey="day" />
        <Tooltip
          content={({ active, payload, label: day }: { active?: boolean; payload?: readonly TooltipRow[]; label?: unknown }) =>
            active && payload?.length ? (
              <TooltipBox
                title={formatLongDay(String(day))}
                rows={[{ key: 'value', name: label, value: Number(payload[0].value ?? 0), color }]}
              />
            ) : null
          }
          cursor={{ stroke: 'var(--chart-axis)' }}
        />
        <Line
          dataKey="value"
          stroke={color}
          strokeWidth={2}
          dot={points.length === 1 ? { r: 4, fill: color, stroke: 'var(--surface)', strokeWidth: 2 } : false}
          activeDot={{ r: 4, stroke: 'var(--surface)', strokeWidth: 2 }}
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
  </div>
)

// Ranked horizontal bars in plain HTML: the name, the bar (thin, rounded at its end) and
// its number at the tip. One series: one colour, unless each row is its own entity.
export const BarList = ({
  rows,
  color = 'var(--series-1)',
}: {
  rows: { key: string; label: ReactNode; value: number; color?: string; title?: string }[]
  color?: string
}) => {
  const top = Math.max(1, ...rows.map((row) => row.value))
  return (
    <ol className="bar-list">
      {rows.map((row) => (
        <li key={row.key} title={row.title ?? `${formatValue(row.value)}`}>
          <span className="bar-list-label">{row.label}</span>
          <span className="bar-list-track">
            <span className="bar-list-bar" style={{ '--share': row.value / top, '--key': row.color ?? color } as CSSProperties} />
            <span className="bar-list-value">{formatTick(row.value)}</span>
          </span>
        </li>
      ))}
    </ol>
  )
}

// A grid of cells (rows × columns) shaded by magnitude in one hue, from the surface (nothing)
// to the full colour (the most); the value of each on hover and in the table view.
export const HeatGrid = ({
  rows,
  columns,
  value,
  describe,
}: {
  rows: string[]
  columns: string[]
  value: (row: number, column: number) => number
  describe: (row: number, column: number, value: number) => string
}) => {
  const top = Math.max(1, ...rows.flatMap((_, row) => columns.map((__, column) => value(row, column))))
  return (
    <div className="heat-grid" style={{ '--columns': columns.length } as CSSProperties}>
      <span />
      {columns.map((column, index) => (
        <span key={column} className="heat-grid-column">
          {index % 3 === 0 ? column : ''}
        </span>
      ))}
      {rows.map((row, rowIndex) => (
        <div key={row} className="heat-grid-row">
          <span className="heat-grid-label">{row}</span>
          {columns.map((column, columnIndex) => {
            const cell = value(rowIndex, columnIndex)
            return (
              <span
                key={column}
                className="heat-grid-cell"
                tabIndex={0}
                title={describe(rowIndex, columnIndex, cell)}
                aria-label={describe(rowIndex, columnIndex, cell)}
                style={{ '--share': `${Math.round((cell / top) * 100)}%` } as CSSProperties}
              />
            )
          })}
        </div>
      ))}
    </div>
  )
}
