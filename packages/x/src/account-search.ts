// Searching X needs a logged-in account (see @social-apis/browser). The search runs in
// the account's headless Chrome: it opens x.com/search like a person would and reads
// the answer of X's own API, so X's client signs the request (x-client-transaction-id).

import { AccountError, markExpired, withAccount } from '@social-apis/browser'
import { createCache } from '@social-apis/core/server'
import { X_BASE_URL } from './consts'

export const SEARCH_TYPES = ['top', 'latest', 'people', 'media'] as const
export type SearchType = (typeof SEARCH_TYPES)[number]

const FILTER: Record<SearchType, string> = { top: '', latest: '&f=live', people: '&f=user', media: '&f=media' }

// The search's GraphQL calls (SearchTimeline or whatever X calls it now).
const isSearchCall = (url: string) => /\/graphql\/[^/]+\/[^/?]*search[^/?]*(\?|$)/i.test(url)

// Searches already made, for a couple of minutes.
const results = createCache({ ttlMs: 2 * 60 * 1000, size: 100 })

// `pages`: how many result pages to load (each further one is a scroll, as in the web).
export const searchWithAccount = ({ query, type, pages = 2 }: { query: string; type: SearchType; pages?: number }) => {
  return results.get(`${type}:${pages}:${query}`, () => search({ query, type, pages }))
}

const search = ({ query, type, pages }: { query: string; type: SearchType; pages: number }) =>
  withAccount('x', async (page) => {
    const url = `${X_BASE_URL}/search?q=${encodeURIComponent(query)}&src=typed_query${FILTER[type]}`
    const captured = await page.capture(isSearchCall, async () => {
      await page.goto(url)
      for (let loaded = 1; loaded < pages; loaded++) {
        await Bun.sleep(2000)
        await page.evaluate('window.scrollTo(0, document.body.scrollHeight)')
      }
    })
    if (!captured.length && /\/i\/flow\/login|onboarding|logout/.test(await page.url())) {
      markExpired('x')
      throw new AccountError('X logged this account out: connect it again', 'session_expired')
    }
    return captured.map((item) => item.body)
  })
