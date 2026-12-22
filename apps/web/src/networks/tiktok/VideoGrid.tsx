import { Link } from 'react-router'
import type { TikTokVideo } from '@social-apis/tiktok/api-types'
import { formatCount } from '../../lib/format'
import { formatDuration } from './shared'

// Vertical covers, like TikTok's grids; each one opens its video page.
export const VideoGrid = ({
  videos,
  empty = 'No hay vídeos.',
  showAuthor = false,
}: {
  videos: TikTokVideo[]
  empty?: string
  showAuthor?: boolean
}) => {
  if (!videos.length) return <p className="empty">{empty}</p>
  return (
    <ul className="tiktok-grid">
      {videos.map((video) => (
        <li key={video.id}>
          <Link to={`/tiktok/video/${video.id}`} className="tiktok-grid-item" title={video.description.slice(0, 200)}>
            {video.cover_url ? (
              <img src={video.cover_url} alt={video.description.slice(0, 120)} loading="lazy" referrerPolicy="no-referrer" />
            ) : (
              <span className="media-grid-placeholder">{video.description.slice(0, 80)}</span>
            )}
            {video.is_pinned && <span className="tiktok-grid-badge">Fijado</span>}
            {video.kind === 'photos' && <span className="tiktok-grid-badge">Fotos</span>}
            {video.duration != null && video.kind === 'video' && (
              <span className="tiktok-grid-duration">{formatDuration(video.duration)}</span>
            )}
            <span className="tiktok-grid-info">
              {showAuthor && video.author && <span className="tiktok-grid-author">@{video.author.username}</span>}
              {video.stats.plays != null && <span>▶ {formatCount(video.stats.plays)}</span>}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
