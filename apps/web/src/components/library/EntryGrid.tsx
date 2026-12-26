import { Link } from 'react-router'
import type { FeedEntry } from '../../lib/feed'
import { formatClock, formatCount } from '../../lib/format'
import { Icon } from '../Icons'
import { t } from '../../lib/i18n'

export type GridShape = 'square' | 'portrait'

// Its picture: the cover, else its first photo or video's.
const pictureOf = (entry: FeedEntry) =>
  entry.cover ?? entry.media[0]?.thumbnail_url ?? (entry.media[0]?.type === 'video' ? null : entry.media[0]?.url) ?? null

// How it's made, when it says nothing: several pictures, or a video.
const formatOf = (entry: FeedEntry) =>
  entry.format ?? (entry.media.length > 1 ? 'carousel' : entry.media[0]?.type === 'video' ? 'video' : null)

// Pinned, or a carousel or set of photos (the corner badge).
const Badge = ({ entry, format }: { entry: FeedEntry; format: string | null }) => {
  if (entry.pinned) return <span className="entry-grid-badge">{t('entries.pinned')}</span>
  if (format !== 'carousel' && format !== 'photos') return null
  return <span className="entry-grid-badge">{format === 'photos' ? t('entries.photos') : t('entries.carousel')}</span>
}

const Duration = ({ entry, format }: { entry: FeedEntry; format: string | null }) => {
  if (entry.duration != null) return <span className="entry-grid-duration">{formatClock(entry.duration)}</span>
  return format === 'video' ? <span className="entry-grid-duration">▶</span> : null
}

// Its views, else its likes.
const Stat = ({ entry }: { entry: FeedEntry }) => {
  if (entry.views != null) return <span>▶ {formatCount(entry.views)}</span>
  if (entry.likes == null) return null
  return (
    <span className="entry-grid-stat">
      <Icon name="heart" size={13} /> {formatCount(entry.likes)}
    </span>
  )
}

const GridItem = ({ entry, showAuthor }: { entry: FeedEntry; showAuthor: boolean }) => {
  const picture = pictureOf(entry)
  const format = formatOf(entry)
  return (
    <li>
      <Link to={entry.path} className="entry-grid-item" title={entry.text.slice(0, 200)}>
        {picture ? (
          <img src={picture} alt={entry.text.slice(0, 120)} loading="lazy" referrerPolicy="no-referrer" />
        ) : (
          <span className="media-grid-placeholder">{entry.text.slice(0, 80)}</span>
        )}
        <Badge entry={entry} format={format} />
        <Duration entry={entry} format={format} />
        <span className="entry-grid-info">
          {showAuthor && entry.author.handle && <span className="entry-grid-author">@{entry.author.handle}</span>}
          <Stat entry={entry} />
        </span>
      </Link>
    </li>
  )
}

// Posts by their pictures, as media networks show a profile; each one opens its post.
// `shape`: square-ish tiles three in a row (Instagram) or tall ones (TikTok).
// `showAuthor`: whose each one is (a list of several accounts: reposts, a place…).
export const EntryGrid = ({
  entries,
  shape = 'portrait',
  showAuthor = false,
  empty = t('entries.none'),
}: {
  entries: FeedEntry[]
  shape?: GridShape
  showAuthor?: boolean
  empty?: string
}) => {
  if (!entries.length) return <p className="empty">{empty}</p>
  return (
    <ul className={shape === 'square' ? 'entry-grid square' : 'entry-grid'}>
      {entries.map((entry) => (
        <GridItem key={entry.id} entry={entry} showAuthor={showAuthor} />
      ))}
    </ul>
  )
}
