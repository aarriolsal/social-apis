import { useState, type ReactNode } from 'react'
import { downloadHref, downloadName } from '../lib/download'
import { isGif, isVideo, type SubtitleTrack } from '../lib/media'
import { Icon } from './Icons'
import { Lightbox } from './Lightbox'
import { VideoPlayer } from './VideoPlayer'
import { t } from '../lib/i18n'

// A photo or video, as the networks' APIs return them.
export type GalleryItem = {
  type: string
  url: string | null
  thumbnail_url: string | null
  width: number | null
  height: number | null
  // A video whose address is only asked for when it's played (a live stream linked from a
  // post: no request until then). `link`: where to see it if it can't play here.
  load?: () => Promise<string | null>
  link?: string
  // Its subtitles, asked for when it's played (some networks only say which there are then).
  subtitles?: () => Promise<SubtitleTrack[]>
}

const ratioOf = (item: GalleryItem) => (item.width && item.height ? `${item.width} / ${item.height}` : undefined)

// The tallest a photo or video alone is shown (as in .mosaic-single).
const SINGLE_MAX_HEIGHT = 640

// A photo or video alone: the frame takes its shape, as wide as fits at most that tall,
// so a tall or square one has no bands beside it.
const singleWidth = (item: GalleryItem) =>
  // As tall as --single-height allows (a page can make it the screen's), else SINGLE_MAX_HEIGHT.
  item.width && item.height
    ? `min(100%, calc(var(--single-height, ${SINGLE_MAX_HEIGHT}px) * ${(item.width / item.height).toFixed(4)}))`
    : undefined

// A video's file to download (streams loaded on play, like lives, are not files).
const downloadOf = (item: GalleryItem, name: string, index: number) => {
  if (item.load || !item.url || !isVideo(item)) return undefined
  const file = downloadName(item.url, name, index, true)
  return { href: downloadHref(item.url, file), name: file }
}

// One tile: a photo opens the viewer; a video plays right there (its cover until then).
// `more`: how many aren't shown (the last tile, blurred, says «+N» and opens the viewer).
const Tile = ({
  item,
  onOpen,
  more = 0,
  single = false,
  onMeasure,
  download,
}: {
  item: GalleryItem
  download?: { href: string; name: string }
  // `at`: the second its video was at, if it was playing here.
  onOpen: (at?: number) => void
  more?: number
  single?: boolean
  // A photo alone whose size wasn't known: its size once loaded.
  onMeasure?: (size: { width: number; height: number }) => void
}) => {
  const picture = item.url ?? item.thumbnail_url
  if (isVideo(item) && (item.url || item.load) && !more)
    return (
      <div className="mosaic-tile">
        <VideoPlayer
          src={item.url}
          load={item.load}
          link={item.link}
          subtitles={item.subtitles}
          poster={item.thumbnail_url}
          gif={isGif(item)}
          // In a timeline it plays silent while on screen (not a live: asked for only on play).
          playInView={Boolean(item.url)}
          ratio={single ? ratioOf(item) : undefined}
          fit={single ? 'contain' : 'cover'}
          download={download}
          onExpand={onOpen}
        />
      </div>
    )
  return (
    <button
      type="button"
      className={more ? 'mosaic-tile mosaic-more' : 'mosaic-tile'}
      onClick={() => onOpen()}
      aria-label={more ? t('gallery.more', { count: more }) : t('gallery.expand')}
    >
      {picture ? (
        <img
          src={isVideo(item) ? (item.thumbnail_url ?? picture) : picture}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          style={single ? { aspectRatio: ratioOf(item) } : undefined}
          onLoad={
            onMeasure
              ? (event) => onMeasure({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })
              : undefined
          }
        />
      ) : (
        <span className="mosaic-missing">{t('gallery.noPreview')}</span>
      )}
      {isVideo(item) && !more && (
        <span className="player-big-play" aria-hidden="true">
          <Icon name="play" size={30} filled />
        </span>
      )}
      {more > 0 && <span className="mosaic-count">+{more}</span>}
    </button>
  )
}

// The photos and videos of a post, as a mosaic: one alone fills the width; two side by
// side; three or more, the first big on the left, the second top right and the third below
// it (blurred with «+N» when there are more). A click opens them in big (see Lightbox).
// `name`: for the downloaded files' names.
// `aside`: what the viewer shows beside the photo or video (the post and its comments).
export const MediaGallery = ({ media, name = 'social-apis', aside }: { media: GalleryItem[]; name?: string; aside?: ReactNode }) => {
  const [open, setOpen] = useState<{ index: number; at: number } | null>(null)
  // The size of a photo alone that came without one (e.g. kept before sizes were).
  const [measured, setMeasured] = useState<{ width: number; height: number } | null>(null)
  if (!media.length) return null
  const shown = media.slice(0, 3)
  const more = media.length > 3 ? media.length - 2 : 0
  const layout = media.length === 1 ? 'single' : media.length === 2 ? 'two' : 'three'

  return (
    <>
      <div
        className={`mosaic mosaic-${layout}`}
        style={
          layout === 'single'
            ? { width: singleWidth(media[0].width && media[0].height ? media[0] : { ...media[0], ...measured }) }
            : undefined
        }
      >
        {shown.map((item, index) => (
          <Tile
            key={`${item.url ?? item.thumbnail_url}-${index}`}
            item={item}
            single={layout === 'single'}
            onMeasure={layout === 'single' && !(item.width && item.height) && !isVideo(item) ? setMeasured : undefined}
            more={index === 2 ? more : 0}
            onOpen={(at) => setOpen({ index, at: at ?? 0 })}
            download={downloadOf(item, name, index)}
          />
        ))}
      </div>
      {open !== null && (
        <Lightbox media={media} start={open.index} startAt={open.at} name={name} aside={aside} onClose={() => setOpen(null)} />
      )}
    </>
  )
}
