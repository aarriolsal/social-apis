import type { ThreadsMedia } from '@social-apis/threads/api-types'

const MediaItem = ({ item }: { item: ThreadsMedia }) => {
  const ratio = item.width && item.height ? `${item.width} / ${item.height}` : undefined

  if (item.type === 'video') {
    return (
      <video
        className="media-item"
        style={{ aspectRatio: ratio }}
        src={item.url ?? undefined}
        poster={item.thumbnail_url ?? undefined}
        controls
        preload="none"
        playsInline
      />
    )
  }

  return (
    <a href={item.url ?? undefined} target="_blank" rel="noreferrer noopener" className="media-link">
      <img className="media-item" style={{ aspectRatio: ratio }} src={item.url ?? undefined} alt="" loading="lazy" referrerPolicy="no-referrer" />
    </a>
  )
}

// One item fills the width; several scroll sideways like the Threads carousel.
export const MediaGallery = ({ media }: { media: ThreadsMedia[] }) => {
  if (!media.length) return null
  return (
    <div className={media.length === 1 ? 'media single' : 'media carousel'}>
      {media.map((item, index) => (
        <MediaItem key={`${item.url}-${index}`} item={item} />
      ))}
    </div>
  )
}
