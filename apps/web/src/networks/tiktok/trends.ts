import type { ContentSearch } from '@social-apis/db/api-types'
import { archiveApi, storedEntry } from '../../lib/archive'
import { periodStart, type TrendPeriod } from '../../lib/periods'
import { source } from '../../lib/sources'

const PAGE = 20

const page = (from: string, offset: number) =>
  archiveApi.search(
    new URLSearchParams({ network: 'tiktok', origin: 'trend', seen_from: from, sort: 'popular', limit: String(PAGE) }),
    offset,
  )

// TikTok's API only says what is trending now (videos of any age): the trends of a period are
// the videos the app saw trending in it (collected on a schedule), most viewed first, page
// after page. Not by publication date: few of them are from the same day.
export const archiveTrends = (period: TrendPeriod) => {
  const from = periodStart(period)
  return source(page(from, 0), (data: ContentSearch) => data.posts.map(storedEntry), {
    next: (data: ContentSearch) => {
      const offset = data.offset + data.posts.length
      return data.posts.length && offset < data.total ? page(from, offset) : null
    },
  })
}
