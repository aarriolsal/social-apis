import type { CSSProperties } from 'react'
import { Link, useParams } from 'react-router'
import type { ProfileHistory } from '@social-apis/db/api-types'
import { Avatar, VerifiedBadge } from '../components/Avatar'
import { Icon } from '../components/Icons'
import { JsonLinks } from '../components/JsonLinks'
import { FeedTimeline } from '../components/library/ForYou'
import { NetworkMark } from '../components/NetworkMark'
import { Async } from '../components/States'
import { useApi } from '../lib/api'
import { archiveApi, storedEntry } from '../lib/archive'
import { formatCount, formatDate, formatFullCount } from '../lib/format'
import { networkById } from '../networks'

type Point = { at: string; value: number }

// A line of how a figure moved, with its first and last values.
const Sparkline = ({ points, label }: { points: Point[]; label: string }) => {
  if (points.length < 2) return null
  const width = 560
  const height = 120
  const values = points.map((point) => point.value)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const times = points.map((point) => new Date(point.at).getTime())
  const start = times[0]
  const span = times.at(-1)! - start || 1
  const x = (time: number) => ((time - start) / span) * (width - 8) + 4
  const y = (value: number) => (max === min ? height / 2 : height - 6 - ((value - min) / (max - min)) * (height - 12))
  const line = points.map((point, index) => `${index ? 'L' : 'M'}${x(times[index]).toFixed(1)},${y(point.value).toFixed(1)}`).join(' ')
  const change = values.at(-1)! - values[0]
  return (
    <figure className="sparkline">
      <figcaption>
        <strong>{label}</strong>{' '}
        <span className={change >= 0 ? 'sparkline-up' : 'sparkline-down'}>
          {change >= 0 ? '+' : ''}
          {formatCount(change)}
        </span>{' '}
        <span className="muted">
          de {formatFullCount(values[0])} a {formatFullCount(values.at(-1)!)} ({formatDate(points[0].at)} → {formatDate(points.at(-1)!.at)})
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${label}: de ${values[0]} a ${values.at(-1)}`}>
        <path d={line} />
      </svg>
    </figure>
  )
}

// /archivo/<network>/<username>: what was kept of a profile and how its figures moved.
export const ArchiveProfilePage = () => {
  const { network = '', username = '' } = useParams()
  const history = useApi<ProfileHistory>(archiveApi.profile(network, username))
  const info = networkById(network)

  return (
    <div className="archive" style={{ '--network': info?.color } as CSSProperties}>
      <p className="muted">
        <Link to="/archivo">← Archivo</Link>
      </p>
      <Async state={history} rows={2} notFound={<p className="empty">Nada guardado de @{username} en esta red todavía.</p>}>
        {(data) => {
          const followers = data.snapshots
            .filter((point) => point.followers != null)
            .map((point) => ({ at: point.at, value: point.followers! }))
          const posts = data.snapshots
            .filter((point) => point.posts_count != null)
            .map((point) => ({ at: point.at, value: point.posts_count! }))
          return (
            <>
              <section className="profile-header">
                <div className="profile-top">
                  <div>
                    <h1>{data.profile.name || data.profile.username}</h1>
                    <p className="profile-handle">
                      {info && <NetworkMark network={info} size={16} />} @{data.profile.username}
                      {data.profile.verified && <VerifiedBadge />}
                    </p>
                  </div>
                  <Avatar src={data.profile.avatar_url} name={data.profile.username} size={72} />
                </div>
                {data.profile.bio && <p className="archive-bio">{data.profile.bio}</p>}
                <p className="profile-stats">
                  {data.profile.followers != null && (
                    <span>
                      <strong>{formatCount(data.profile.followers)}</strong> seguidores
                    </span>
                  )}
                  <span>
                    <strong>{data.profile.posts_kept}</strong> publicaciones guardadas
                  </span>
                  <span className="muted">
                    Visto por primera vez el {formatDate(data.profile.first_seen)}, la última el {formatDate(data.profile.last_seen)}
                  </span>
                </p>
                <div className="profile-actions">
                  <Link to={`/${network}/@${data.profile.username}`} className="text-button">
                    <Icon name="user" size={14} /> Ver el perfil ahora
                  </Link>
                </div>
              </section>
              <h2 className="subsection-title">Evolución</h2>
              {followers.length > 1 || posts.length > 1 ? (
                <>
                  <Sparkline points={followers} label="Seguidores" />
                  <Sparkline points={posts} label="Publicaciones" />
                </>
              ) : (
                <p className="hint-inline muted">
                  Hace falta verlo en días distintos: sus cifras se apuntan como mucho una vez por hora cada vez que se abre (
                  {data.snapshots.length} {data.snapshots.length === 1 ? 'anotación' : 'anotaciones'} hasta ahora).
                </p>
              )}
              <h2 className="subsection-title">Lo último guardado</h2>
              {data.posts.length ? (
                <FeedTimeline entries={data.posts.map(storedEntry)} />
              ) : (
                <p className="empty">Ninguna publicación guardada.</p>
              )}
              <p className="see-more">
                <Link to={`/archivo?network=${network}&author=${encodeURIComponent(data.profile.username)}`}>
                  Todas sus publicaciones guardadas →
                </Link>
              </p>
            </>
          )
        }}
      </Async>
      <JsonLinks paths={[archiveApi.profile(network, username)]} />
    </div>
  )
}
