import { Link } from 'react-router'
import type { TikTokLive } from '@social-apis/tiktok/api-types'
import { Avatar } from '../../components/Avatar'
import { JsonLinks } from '../../components/JsonLinks'
import { Async } from '../../components/States'
import { useApi } from '../../lib/api'
import { tiktokApi } from './api'
import { formatCount } from '../../lib/format'
import { t } from '../../lib/i18n'

// Lives in progress; each opens in TikTok (the stream needs its player).
export const LiveRooms = ({ limit }: { limit?: number }) => {
  const live = useApi<TikTokLive>(tiktokApi.live())
  return (
    <Async state={live} rows={2}>
      {(data) =>
        data.rooms.length ? (
          <ul className="live-grid">
            {(limit ? data.rooms.slice(0, limit) : data.rooms).map((room) => (
              <li key={room.id} className="live-card">
                <a href={room.url} target="_blank" rel="noreferrer noopener" className="live-cover">
                  {room.cover_url && <img src={room.cover_url} alt="" loading="lazy" referrerPolicy="no-referrer" />}
                  <span className="live-badge">{t('net.liveBadge')}</span>
                  {room.viewers != null && <span className="entry-grid-duration">👁 {formatCount(room.viewers)}</span>}
                </a>
                <Link to={`/tiktok/@${room.host.username}`} className="live-host">
                  <Avatar src={room.host.avatar_url} name={room.host.username} size={28} />
                  <span>
                    <strong>{room.title || room.host.name}</strong>
                    <small className="muted">@{room.host.username}</small>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">{t('tiktok.noLive')}</p>
        )
      }
    </Async>
  )
}

export const TikTokLivePage = () => (
  <>
    <div className="tab-toolbar">
      <span className="muted">{t('tiktok.liveIntro')}</span>
    </div>
    <LiveRooms />
    <JsonLinks paths={[tiktokApi.live()]} />
  </>
)
