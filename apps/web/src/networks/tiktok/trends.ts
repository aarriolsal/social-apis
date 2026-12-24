import type { ContentSearch } from '@social-apis/db/api-types'
import { archiveApi, storedEntry } from '../../lib/archive'
import { periodStart, type TrendPeriod } from '../../lib/periods'
import { source } from '../../lib/sources'

const PAGE = 20

const page = (from: string, offset: number) =>
  archiveApi.search(new URLSearchParams({ network: 'tiktok', from, sort: 'popular', limit: String(PAGE) }), offset)

// TikTok's API only says what is trending now, with videos of any age: the trends of a period
// are the most viewed videos the app kept that were published in it, page after page.
export const archiveTrends = (period: TrendPeriod) => {
  const from = periodStart(period)
  return source(page(from, 0), (data: ContentSearch) => data.posts.map(storedEntry), {
    next: (data: ContentSearch) => {
      const offset = data.offset + data.posts.length
      return data.posts.length && offset < data.total ? page(from, offset) : null
    },
  })
}
