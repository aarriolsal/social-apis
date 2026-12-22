import { Link } from 'react-router'
import { formatCount } from '../../lib/format'
import { Icon } from '../../components/Icons'

export type GridItem = {
  id: string
  path: string
  thumbnail_url: string | null
  caption: string
  kind: string
  plays?: number | null
  likes?: number | null
}

// Square thumbnails, like a profile grid; each one opens its post.
export const MediaGrid = ({ items, empty = 'No hay publicaciones.' }: { items: GridItem[]; empty?: string }) => {
  if (!items.length) return <p className="empty">{empty}</p>
  return (
    <ul className="media-grid">
      {items.map((item) => (
        <li key={item.id}>
          <Link to={item.path} className="media-grid-item" title={item.caption.slice(0, 200)}>
            {item.thumbnail_url ? (
              <img src={item.thumbnail_url} alt={item.caption.slice(0, 120)} loading="lazy" referrerPolicy="no-referrer" />
            ) : (
              <span className="media-grid-placeholder">{item.caption.slice(0, 80)}</span>
            )}
            {item.kind !== 'image' && <span className="media-grid-badge">{item.kind === 'carousel' ? '❐' : '▶'}</span>}
            {(item.plays != null || item.likes != null) && (
              <span className="media-grid-stat">
                {item.plays != null ? (
                  <>▶ {formatCount(item.plays)}</>
                ) : (
                  <>
                    <Icon name="heart" size={13} /> {formatCount(item.likes!)}
                  </>
                )}
              </span>
            )}
          </Link>
        </li>
      ))}
    </ul>
  )
}
