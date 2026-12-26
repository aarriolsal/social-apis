// The statistics of growth: how the followed profiles' followers move and which posts gain
// the most views.
import type { Stats } from '@social-apis/db/apiTypes'
import { Link } from 'react-router'
import { Avatar } from '../components/Avatar'
import { BarList, ChartCard, Sparkline } from '../components/charts/Charts'
import { NetworkMark } from '../components/NetworkMark'
import { profilePath } from '../components/library/accounts'
import { formatValue } from '../lib/charts'
import { formatCount } from '../lib/format'
import { t } from '../lib/i18n'
import { networkById } from '../networks/registry'
import { networkColor, networkName } from './statsSeries'

// A network's mark, if the network is registered (old rows may name one that no longer is).
export const Mark = ({ network }: { network: string }) => {
  const known = networkById(network)
  return known ? <NetworkMark network={known} size={14} /> : null
}

// One small chart per followed profile, each on its own scale (their sizes differ too much
// to share an axis).
export const Followers = ({ stats }: { stats: Stats }) => {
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

export const Growing = ({ stats }: { stats: Stats }) =>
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
