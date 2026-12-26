import type { Stats } from '@social-apis/db/apiTypes'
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
import { language, t } from '../lib/i18n'

const PERIODS = [
  { days: '7', label: t('stats.days', { count: 7 }) },
  { days: '30', label: t('stats.days', { count: 30 }) },
  { days: '90', label: t('stats.days', { count: 90 }) },
]

const ORIGIN_LABEL: Record<string, string> = {
  trend: t('stats.origin.trend'),
  search: t('stats.origin.search'),
  tag: t('stats.origin.tag'),
  place: t('stats.origin.place'),
  community: t('stats.origin.community'),
  profile: t('stats.origin.profile'),
  story: t('stats.origin.story'),
}

// Monday first, short, in the app's language (1 Jan 2024 was a Monday).
const weekday = new Intl.DateTimeFormat(language(), { weekday: 'short', timeZone: 'UTC' })
const WEEKDAYS = Array.from({ length: 7 }, (_, index) => {
  const name = weekday.format(new Date(Date.UTC(2024, 0, 1 + index))).replace('.', '')
  return name.slice(0, 1).toUpperCase() + name.slice(1)
})
const HOURS = Array.from({ length: 24 }, (_, hour) => `${hour}h`)

// A network's mark, if the network is registered (old rows may name one that no longer is).
const Mark = ({ network }: { network: string }) => {
  const known = networkById(network)
  return known ? <NetworkMark network={known} size={14} /> : null
}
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
      <dt>{t('stats.newIn', { period })}</dt>
      <dd>{formatCount(stats.totals.new_posts)}</dd>
    </div>
    <div>
      <dt>{t('stats.keptTotal')}</dt>
      <dd>{formatCount(stats.totals.posts)}</dd>
    </div>
    <div>
      <dt>{t('stats.profiles')}</dt>
      <dd>{formatCount(stats.totals.profiles)}</dd>
    </div>
    <div>
      <dt>{t('stats.hashtagsIn', { period })}</dt>
      <dd>{formatCount(stats.totals.hashtags)}</dd>
    </div>
    <div>
      <dt>{t('stats.deletedIn', { period })}</dt>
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
      title={t('stats.keptTitle')}
      subtitle={t('stats.keptSubtitle')}
      legend={series}
      table={{
        columns: [t('stats.day'), ...series.map((item) => item.name)],
        rows: data.map((row) => [formatDay(String(row.day)), ...ids.map((id) => Number(row[id]))]),
      }}
    >
      <DayColumns data={data} series={series} />
    </ChartCard>
  )
}

const Origins = ({ stats }: { stats: Stats }) => (
  <ChartCard
    title={t('stats.originsTitle')}
    subtitle={t('stats.originsSubtitle')}
    table={{
      columns: [t('stats.origin_column'), t('stats.posts')],
      rows: stats.origins.map((row) => [ORIGIN_LABEL[row.kind] ?? row.kind, row.posts]),
    }}
  >
    <BarList rows={stats.origins.map((row) => ({ key: row.kind, label: ORIGIN_LABEL[row.kind] ?? row.kind, value: row.posts }))} />
  </ChartCard>
)

const Hashtags = ({ stats }: { stats: Stats }) => (
  <ChartCard
    title={t('stats.hashtagsTitle')}
    subtitle={t('stats.hashtagsSubtitle')}
    table={{ columns: [t('stats.hashtag'), t('stats.posts')], rows: stats.hashtags.map((row) => [`#${row.tag}`, row.posts]) }}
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
      title={t('stats.hoursTitle')}
      subtitle={t('stats.hoursSubtitle')}
      table={{
        columns: [t('stats.day'), ...HOURS],
        rows: WEEKDAYS.map((day, row) => [day, ...HOURS.map((_, column) => value(row, column))]),
      }}
    >
      <HeatGrid
        rows={WEEKDAYS}
        columns={HOURS}
        value={value}
        describe={(row, column, posts) => t('stats.hourCell', { day: WEEKDAYS[row], hour: column, posts: formatValue(posts) })}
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
            <Mark network={row.network} /> {networkName(row.network)}
          </span>
        ),
        value: row[pick] ?? 0,
        color: networkColor(row.network),
        title: t('stats.engagementCell', {
          network: networkName(row.network),
          value: formatValue(row[pick] ?? 0),
          posts: formatValue(row.posts),
        }),
      }))
  const table = {
    columns: [t('stats.network'), t('stats.posts'), t('stats.likesAverage'), t('stats.viewsAverage')],
    rows: stats.engagement.map((row) => [networkName(row.network), row.posts, row.likes ?? '—', row.views ?? '—']),
  }
  return (
    <>
      <ChartCard title={t('stats.likesAverage')} subtitle={t('stats.likesSubtitle')} table={table}>
        <BarList rows={rows('likes')} />
      </ChartCard>
      <ChartCard title={t('stats.viewsAverage')} subtitle={t('stats.viewsSubtitle')} table={table}>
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
      title={t('stats.topicsTitle')}
      subtitle={
        <>
          {t('stats.topicsSubtitle')} <Link to="/recoleccion">{t('layout.collect')}</Link>
        </>
      }
      legend={series}
      table={{
        columns: [t('stats.day'), ...series.map((item) => item.name)],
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
      title={t('stats.followersTitle')}
      subtitle={t('stats.followersSubtitle')}
      table={{
        columns: [t('stats.profile'), t('stats.network'), t('stats.firstValue'), t('stats.lastValue'), t('stats.change')],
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
                  label={t('stats.followers')}
                />
              ) : (
                <p className="muted follower-empty">{t('stats.noValues')}</p>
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
      title={t('stats.growingTitle')}
      subtitle={t('stats.growingSubtitle')}
      table={{
        columns: [t('stats.post'), t('stats.network'), t('stats.gained'), t('stats.views')],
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
              <Mark network={post.network} />
              <strong>{post.author ? `@${post.author}` : networkName(post.network)}</strong>
              <span className="muted">{post.text || t('stats.noText')}</span>
            </Link>
          ),
          value: post.gained,
          color: networkColor(post.network),
          title: t('stats.gainedCell', { gained: formatValue(post.gained), views: formatValue(post.views) }),
        }))}
      />
    </ChartCard>
  ) : null

const Runs = ({ stats }: { stats: Stats }) => {
  const runs: Series[] = [
    { key: 'ok', name: t('stats.ok'), color: seriesColor(0) },
    { key: 'failed', name: t('stats.failed'), color: 'var(--series-critical)' },
  ]
  const brought: Series[] = [{ key: 'posts', name: t('stats.posts'), color: seriesColor(0) }]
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
    columns: [t('stats.day'), t('stats.ok'), t('stats.failed'), t('stats.brought')],
    rows: data.map((row) => [formatDay(String(row.day)), Number(row.ok), Number(row.failed), Number(row.posts)]),
  }
  return (
    <>
      <ChartCard title={t('stats.runsTitle')} subtitle={t('stats.runsSubtitle')} legend={runs} table={table}>
        <DayColumns data={data} series={runs} height={200} />
      </ChartCard>
      <ChartCard title={t('stats.broughtTitle')} subtitle={t('stats.broughtSubtitle')} table={table}>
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
  const period = (PERIODS.find((item) => item.days === days) ?? PERIODS[0]).label

  return (
    <div className="profile-page wide stats-page">
      <header className="archive-hero">
        <h1>{t('stats.title')}</h1>
        <div className="stats-filters">
          <div className="segmented" role="tablist" aria-label={t('common.period')}>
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
