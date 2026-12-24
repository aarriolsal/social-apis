import type { TikTokVideo } from '@social-apis/tiktok/api-types'
import { LoadMore } from '../../components/LoadMore'
import { Async } from '../../components/States'
import { useApi } from '../../lib/api'
import { useMorePages } from '../../lib/morePages'
import { VideoGrid } from './VideoGrid'

// A page of videos (`videos`, or `stories` for a profile's stories) and where the next one is.
type VideoPage = { videos?: TikTokVideo[]; stories?: TikTokVideo[]; next_cursor: string | null }

const videosOf = (page: VideoPage) => page.videos ?? page.stories ?? []

// A grid of videos that goes on page after page (a profile's videos or reposts, a playlist):
// the next one loads when scrolling reaches the end. `pathFor(cursor)`: where each page is.
export const PagedVideos = ({
  pathFor,
  empty,
  showAuthor = false,
}: {
  pathFor: (cursor?: string) => string
  empty: string
  showAuthor?: boolean
}) => {
  const first = useApi<VideoPage>(pathFor())
  const more = useMorePages(first.status === 'success' ? first.data : null, pathFor, videosOf)

  return (
    <Async state={first} rows={3}>
      {(data) => {
        const seen = new Set<string>()
        const videos = [...videosOf(data), ...more.items].filter((video) => !seen.has(video.id) && seen.add(video.id))
        return (
          <>
            <VideoGrid videos={videos} empty={empty} showAuthor={showAuthor} />
            <LoadMore
              hasMore={more.hasMore}
              loading={more.loading}
              error={more.error}
              onLoad={() => void more.loadMore()}
              onlyAfterScroll
              label="Cargando más vídeos…"
            />
          </>
        )
      }}
    </Async>
  )
}
