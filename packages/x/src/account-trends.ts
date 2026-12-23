// What's trending now, with the connected account: the topics of x.com's Global Trending
// (x.com/i/jf/global-trending/home), which only lists them logged in. Each one's posts are
// read without the account (/trending?topic=). The list comes inside the page's HTML
// (ssr.ts) and X refreshes it every 20 minutes, so it is kept 10.

import { AccountError, markExpired, withAccount } from '@social-apis/browser'
import { waitUntilLive } from './account-search'
import { X_BASE_URL } from './consts'
import { ssrResponses } from './ssr'

export type XTrendsData = { topics: string[]; categories: { id: string; name: string }[] }

const KEEP_MS = 10 * 60 * 1000
let kept: { data: XTrendsData; at: number } | null = null

const PAGE = `${X_BASE_URL}/i/jf/global-trending/home`

export const fetchTrendsWithAccount = async () => {
  if (kept && Date.now() - kept.at < KEEP_MS) return kept.data
  return withAccount(
    'x',
    async (page) => {
      const captured = await page.capture(
        (url) => url.split('?')[0] === PAGE,
        async () => {
          await page.goto(PAGE)
          await waitUntilLive(page)
        },
        { raw: true },
      )
      const html = captured.map((item) => String(item.body)).find((body) => body.trimStart().startsWith('<'))
      let answers: unknown[] = []
      try {
        answers = html ? ssrResponses(html) : []
      } catch {
        answers = []
      }
      const data: XTrendsData = { topics: [], categories: [] }
      for (const answer of answers) {
        const found = (answer as { data?: Record<string, unknown> }).data ?? {}
        if (Array.isArray(found.fetch_grok_tags_for_explore))
          data.topics = found.fetch_grok_tags_for_explore.filter((tag) => typeof tag === 'string')
        if (Array.isArray(found.fetch_grok_categories_for_global_trending))
          data.categories = found.fetch_grok_categories_for_global_trending
      }
      if (!data.topics.length) {
        if (/\/i\/flow\/login|onboarding|logout/.test(await page.url())) {
          markExpired('x')
          throw new AccountError('X logged this account out: connect it again', 'session_expired')
        }
        return null
      }
      kept = { data, at: Date.now() }
      return data
    },
    { tab: 'x:trends' },
  )
}
