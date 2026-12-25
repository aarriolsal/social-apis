import type { Stats } from '@social-apis/db/api-types'
import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Avatar } from '../components/Avatar'
import { BarList, ChartCard, DayColumns, DayLines, HeatGrid, Sparkline } from '../components/charts/Charts'
import { JsonLinks } from '../components/JsonLinks'
import { NetworkMark } from '../components/NetworkMark'
import { Async } from '../components/States'
import { profilePath } from '../components/library/accounts'
import { useApi } from '../lib/api'
import { formatDay, formatValue, seriesColor, viewerTimeZone, type Series } from '../lib/charts'
import { formatCount } from '../lib/format'
import { useUpdateParams } from '../lib/useUpdateParams'
import { NETWORKS, networkById } from '../networks'
import { NetworkChips } from './CollectParts'
import { language } from '../lib/i18n'

const PERIODS = [
  { days: '7', label: '7 días' },
  { days: '30', label: '30 días' },
  { days: '90', label: '90 días' },
]

const ORIGIN_LABEL: Record<string, string> = {
  trend: 'Tendencias',
  search: 'Búsquedas',
  tag: 'Hashtags y temas',
  place: 'Lugares',
  community: 'Comunidades',
  profile: 'Perfiles',
  story: 'Historias',
}

const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
const HOURS = Array.from({ length: 24 }, (_, hour) => `${hour}h`)

// Each network keeps its colour (its place among all networks), whatever is shown.
const networkColor = (id: string) =>
  seriesColor(
    Math.max(
      0,
      NETWORKS.findIndex((network) => network.id === id),
    ),
  )
const networkName = (id: string) => networkById(id)?.name ?? id

// Rows of a chart by day: { day, <key>: value… }, with every day of the period (zeros too).
const byDay = (days: string[], values: { day: string; key: string; value: number }[], keys: string[]): Record<string, string | number>[] =>
  days.map((day) => ({
    day,
    ...Object.fromEntries(keys.map((key) => [key, values.find((item) => item.day === day && item.key === key)?.value ?? 0])),
  }))

const Tiles = ({ stats, period }: { stats: Stats; period: string }) => (
  <dl className="stat-tiles">
    <div>
      <dt>Nuevas en {period}</dt>
      <dd>{formatCount(stats.totals.new_posts)}</dd>
    </div>
    <div>
      <dt>Guardadas en total</dt>
      <dd>{formatCount(stats.totals.posts)}</dd>
    </div>
    <div>
      <dt>Perfiles</dt>
      <dd>{formatCount(stats.totals.profiles)}</dd>
    </div>
    <div>
      <dt>Hashtags en {period}</dt>
      <dd>{formatCount(stats.totals.hashtags)}</dd>
    </div>
    <div>
      <dt>Eliminadas en {period}</dt>
      <dd>{stats.totals.deleted ? <Link to="/archivo?deleted=1">{formatCount(stats.totals.deleted)}</Link> : '0'}</dd>
    </div>
  </dl>
)

const Kept = ({ stats }: { stats: Stats }) => {
  const ids = NETWORKS.map((network) => network.id).filter((id) => stats.daily.some((row) => row.network === id))
  const series: Series[] = ids.map((id) => ({ key: id, name: networkName(id), color: networkColor(id) }))
  const data = byDay(
    stats.days,
    stats.daily.map((row) => ({ day: row.day, key: row.network, value: row.posts })),
    ids,
  )
  return (
    <ChartCard
      wide
      title="Publicaciones guardadas por día"
      subtitle="Las que la app vio por primera vez cada día, por red"
      legend={series}
      table={{
        columns: ['Día', ...series.map((item) => item.name)],
        rows: data.map((row) => [formatDay(String(row.day)), ...ids.map((id) => Number(row[id]))]),
      }}
    >
      <DayColumns data={data} series={series} />
    </ChartCard>
  )
}

const Origins = ({ stats }: { stats: Stats }) => (
  <ChartCard
    title="De dónde vienen"
    subtitle="Lo que la recolección trajo sin ser de un perfil abierto"
    table={{ columns: ['Origen', 'Publicaciones'], rows: stats.origins.map((row) => [ORIGIN_LABEL[row.kind] ?? row.kind, row.posts]) }}
  >
    <BarList rows={stats.origins.map((row) => ({ key: row.kind, label: ORIGIN_LABEL[row.kind] ?? row.kind, value: row.posts }))} />
  </ChartCard>
)

const Hashtags = ({ stats }: { stats: Stats }) => (
  <ChartCard
    title="Hashtags más usados"
    subtitle="En lo publicado en el periodo"
    table={{ columns: ['Hashtag', 'Publicaciones'], rows: stats.hashtags.map((row) => [`#${row.tag}`, row.posts]) }}
  >
    <BarList
      rows={stats.hashtags.map((row) => ({
        key: row.tag,
        label: <Link to={`/archivo?hashtag=${encodeURIComponent(row.tag)}`}>#{row.tag}</Link>,
        value: row.posts,
      }))}
    />
  </ChartCard>
)

const Hours = ({ stats }: { stats: Stats }) => {
  const value = (row: number, column: number) => stats.hours.find((item) => item.dow === row + 1 && item.hour === column)?.posts ?? 0
  return (
    <ChartCard
      wide
      title="Cuándo se publica"
      subtitle="Publicaciones del periodo por día de la semana y hora (la tuya)"
      table={{
        columns: ['Día', ...HOURS],
        rows: WEEKDAYS.map((day, row) => [day, ...HOURS.map((_, column) => value(row, column))]),
      }}
    >
      <HeatGrid
        rows={WEEKDAYS}
        columns={HOURS}
        value={value}
        describe={(row, column, posts) => `${WEEKDAYS[row]} a las ${column}h: ${formatValue(posts)} publicaciones`}
      />
    </ChartCard>
  )
}

const Engagement = ({ stats }: { stats: Stats }) => {
  const rows = (pick: 'likes' | 'views') =>
    stats.engagement
      .filter((row) => row[pick] != null)
      .map((row) => ({
        key: row.network,
        label: (
          <span className="bar-list-network">
            {networkById(row.network) && <NetworkMark network={networkById(row.network)!} size={14} />} {networkName(row.network)}
          </span>
        ),
        value: row[pick] ?? 0,
        color: networkColor(row.network),
        title: `${networkName(row.network)}: ${formatValue(row[pick] ?? 0)} de media en ${formatValue(row.posts)} publicaciones`,
      }))
  const table = {
    columns: ['Red', 'Publicaciones', 'Me gusta de media', 'Visualizaciones de media'],
    rows: stats.engagement.map((row) => [networkName(row.network), row.posts, row.likes ?? '—', row.views ?? '—']),
  }
  return (
    <>
      <ChartCard title="Me gusta de media" subtitle="Por publicación del periodo, en cada red" table={table}>
        <BarList rows={rows('likes')} />
      </ChartCard>
      <ChartCard title="Visualizaciones de media" subtitle="Solo las redes que las dan" table={table}>
        <BarList rows={rows('views')} />
      </ChartCard>
    </>
  )
}

const Topics = ({ stats }: { stats: Stats }) => {
  if (!stats.topics.length) return null
  // Past 8 series the colours would repeat: the 8 with most posts.
  const shown = [...stats.topics]
    .map((topic) => ({ ...topic, total: topic.days.reduce((sum, item) => sum + item.posts, 0) }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 8)
    .sort((a, b) => a.query.localeCompare(b.query, language()))
  const series: Series[] = shown.map((topic, index) => ({ key: `t${index}`, name: topic.query, color: seriesColor(index) }))
  const data = byDay(
    stats.days,
    shown.flatMap((topic, index) => topic.days.map((item) => ({ day: item.day, key: `t${index}`, value: item.posts }))),
    series.map((item) => item.key),
  )
  return (
    <ChartCard
      wide
      title="Temas"
      subtitle={
        <>
          Lo publicado cada día sobre cada tema de <Link to="/recoleccion">Recolección</Link>
        </>
      }
      legend={series}
      table={{
        columns: ['Día', ...series.map((item) => item.name)],
        rows: data.map((row) => [formatDay(String(row.day)), ...series.map((item) => Number(row[item.key]))]),
      }}
    >
      <DayLines data={data} series={series} />
    </ChartCard>
  )
}

// One small chart per followed profile, each on its own scale (their sizes differ too much
// to share an axis).
const Followers = ({ stats }: { stats: Stats }) => {
  if (!stats.followers.length) return null
  return (
    <ChartCard
      wide
      title="Seguidores de lo que sigues"
      subtitle="La última cifra de cada día; cada perfil con su propia escala"
      table={{
        columns: ['Perfil', 'Red', 'Primera cifra', 'Última cifra', 'Cambio'],
        rows: stats.followers.map((profile) => {
          const first = profile.points[0]?.followers
          const last = profile.points.at(-1)?.followers
          return [
            `@${profile.username}`,
            networkName(profile.network),
            first ?? '—',
            last ?? '—',
            first != null && last != null ? last - first : '—',
          ]
        }),
      }}
    >
      <ul className="follower-cards">
        {stats.followers.map((profile) => {
          const network = networkById(profile.network)
          const first = profile.points[0]?.followers
          const last = profile.points.at(-1)?.followers
          const change = first != null && last != null ? last - first : null
          const path = profilePath(profile.network, profile.username)
          const who = (
            <>
              <Avatar src={profile.avatar_url} name={profile.name ?? profile.username} size={32} />
              <span className="follower-name">
                <strong>{profile.name ?? profile.username}</strong>
                <span className="muted">
                  {network && <NetworkMark network={network} size={12} />} @{profile.username}
                </span>
              </span>
            </>
          )
          return (
            <li key={`${profile.network}:${profile.username}`} className="follower-card">
              {path ? (
                <Link to={path} className="follower-who">
                  {who}
                </Link>
              ) : (
                <span className="follower-who">{who}</span>
              )}
              <p className="follower-figures">
                <strong>{last != null ? formatCount(last) : '—'}</strong>
                {change != null && (
                  <span className={change > 0 ? 'delta up' : change < 0 ? 'delta down' : 'delta'}>
                    {change > 0 ? '+' : ''}
                    {formatValue(change)}
                  </span>
                )}
              </p>
              {profile.points.length ? (
                <Sparkline
                  points={profile.points.map((point) => ({ day: point.day, value: point.followers }))}
                  color={networkColor(profile.network)}
                  label="Seguidores"
                />
              ) : (
                <p className="muted follower-empty">Sin cifras en el periodo</p>
              )}
            </li>
          )
        })}
      </ul>
    </ChartCard>
  )
}

const Growing = ({ stats }: { stats: Stats }) =>
  stats.growing.length ? (
    <ChartCard
      wide
      title="Las que más visualizaciones ganan"
      subtitle="Entre su primera y su última cifra del periodo"
      table={{
        columns: ['Publicación', 'Red', 'Ganadas', 'Visualizaciones'],
        rows: stats.growing.map((post) => [
          `${post.author ? `@${post.author}: ` : ''}${post.text}`,
          networkName(post.network),
          post.gained,
          post.views,
        ]),
      }}
    >
      <BarList
        rows={stats.growing.map((post) => ({
          key: `${post.network}:${post.id}`,
          label: (
            <Link to={post.path} className="bar-list-post">
              {networkById(post.network) && <NetworkMark network={networkById(post.network)!} size={14} />}
              <strong>{post.author ? `@${post.author}` : networkName(post.network)}</strong>
              <span className="muted">{post.text || 'Sin texto'}</span>
            </Link>
          ),
          value: post.gained,
          color: networkColor(post.network),
          title: `+${formatValue(post.gained)} (${formatValue(post.views)} en total)`,
        }))}
      />
    </ChartCard>
  ) : null

const Runs = ({ stats }: { stats: Stats }) => {
  const runs: Series[] = [
    { key: 'ok', name: 'Bien', color: seriesColor(0) },
    { key: 'failed', name: 'Con error', color: 'var(--series-critical)' },
  ]
  const brought: Series[] = [{ key: 'posts', name: 'Publicaciones', color: seriesColor(0) }]
  const data = byDay(
    stats.days,
    stats.runs.flatMap((row) => [
      { day: row.day, key: 'ok', value: row.ok },
      { day: row.day, key: 'failed', value: row.failed },
      { day: row.day, key: 'posts', value: row.posts },
    ]),
    ['ok', 'failed', 'posts'],
  )
  const table = {
    columns: ['Día', 'Bien', 'Con error', 'Publicaciones traídas'],
    rows: data.map((row) => [formatDay(String(row.day)), Number(row.ok), Number(row.failed), Number(row.posts)]),
  }
  return (
    <>
      <ChartCard title="Ejecuciones de la recolección" subtitle="Cada día, bien o con error" legend={runs} table={table}>
        <DayColumns data={data} series={runs} height={200} />
      </ChartCard>
      <ChartCard title="Lo que trajo la recolección" subtitle="Publicaciones que devolvieron sus ejecuciones" table={table}>
        <DayColumns data={data} series={brought} height={200} />
      </ChartCard>
    </>
  )
}

// /estadisticas: everything the app knows, in charts — what was kept and from where, when it
// is published, the topics, how the followed profiles grow and how the collection goes.
export const StatsPage = () => {
  const [params] = useSearchParams()
  const [, update] = useUpdateParams()
  const days = PERIODS.find((period) => period.days === params.get('periodo'))?.days ?? '30'
  const network = params.get('red')
  const path = useMemo(() => {
    const query = new URLSearchParams({ days, tz: viewerTimeZone() })
    if (network) query.set('network', network)
    return `/api/stats?${query}`
  }, [days, network])
  const stats = useApi<Stats>(path)
  const period = PERIODS.find((item) => item.days === days)!.label

  return (
    <div className="profile-page wide stats-page">
      <header className="archive-hero">
        <h1>Estadísticas</h1>
        <div className="stats-filters">
          <div className="segmented" role="tablist" aria-label="Periodo">
            {PERIODS.map((item) => (
              <button
                key={item.days}
                type="button"
                role="tab"
                aria-selected={days === item.days}
                className={days === item.days ? 'active' : undefined}
                onClick={() => update({ periodo: item.days === '30' ? null : item.days })}
              >
                {item.label}
              </button>
            ))}
          </div>
          <NetworkChips ids={NETWORKS.map((item) => item.id)} value={network} onChange={(id) => update({ red: id })} />
        </div>
      </header>
      <Async state={stats} rows={6}>
        {(data) => (
          <>
            <Tiles stats={data} period={period} />
            <div className="chart-grid">
              <Kept stats={data} />
              <Origins stats={data} />
              <Hashtags stats={data} />
              <Hours stats={data} />
              <Engagement stats={data} />
              <Topics stats={data} />
              <Followers stats={data} />
              <Growing stats={data} />
              <Runs stats={data} />
            </div>
          </>
        )}
      </Async>
      <JsonLinks paths={[path]} />
    </div>
  )
}
