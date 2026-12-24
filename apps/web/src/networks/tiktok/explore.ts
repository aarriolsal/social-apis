import type { TikTokExplore } from '@social-apis/tiktok/api-types'
import type { FeedEntry } from '../../lib/feed'
import { source, type Source } from '../../lib/sources'
import { tiktokApi } from './api'
import { tiktokEntry } from './feed'

// The videos of tiktok.com's start, for the home page's «Explorar». Every call to explore
// brings other videos: the next page is the same call, with a different URL (the last video
// seen) so nothing in between keeps the previous answer.
const ALL = 120
const page = (after?: string) =>
  source(
    after ? `${tiktokApi.explore(ALL)}&batch=${after}` : tiktokApi.explore(ALL),
    (data: TikTokExplore) => data.videos.map((video) => tiktokEntry(video)),
    {
      next: (data) => (data.videos.length ? `${tiktokApi.explore(ALL)}&batch=${data.videos[data.videos.length - 1].id}` : null),
    },
  )

export const useTikTokExplore = (): Source<FeedEntry[]> => page()
