import type { TikTokVideo } from '@social-apis/tiktok/api-types'
import { LoadMore } from '../../components/LoadMore'
import { Async } from '../../components/States'
import { useApi } from '../../lib/api'
import { useMorePages } from '../../lib/morePages'
import { VideoGrid } from './VideoGrid'

type VideoPage = { videos: TikTokVideo[]; next_cursor: string | null }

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
  const more = useMorePages(first.status === 'success' ? first.data : null, pathFor, (page) => page.videos)

  return (
    <Async state={first} rows={3}>
      {(data) => {
        const seen = new Set<string>()
        const videos = [...data.videos, ...more.items].filter((video) => !seen.has(video.id) && seen.add(video.id))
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
