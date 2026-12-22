// Searching X needs a logged-in account (see @social-apis/browser). The search runs in
// the account's headless Chrome: it opens x.com/search like a person would and reads
// the answer of X's own API, so X's client signs the request (x-client-transaction-id).

import { AccountError, markExpired, withAccount } from '@social-apis/browser'
import { X_BASE_URL } from './consts'

export const SEARCH_TYPES = ['top', 'latest', 'people', 'media'] as const
export type SearchType = (typeof SEARCH_TYPES)[number]

const FILTER: Record<SearchType, string> = { top: '', latest: '&f=live', people: '&f=user', media: '&f=media' }

// The search's GraphQL calls (SearchTimeline or whatever X calls it now).
const isSearchCall = (url: string) => /\/graphql\/[^/]+\/[^/?]*search[^/?]*(\?|$)/i.test(url)

const RESULT_TTL_MS = 2 * 60 * 1000
const results = new Map<string, { at: number; bodies: Promise<unknown[]> }>()

// `pages`: how many result pages to load (each further one is a scroll, as in the web).
export const searchWithAccount = ({ query, type, pages = 2 }: { query: string; type: SearchType; pages?: number }) => {
  const key = `${type}:${pages}:${query}`
  const cached = results.get(key)
  if (cached && Date.now() - cached.at < RESULT_TTL_MS) return cached.bodies

  const bodies = withAccount('x', async (page) => {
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
  results.set(key, { at: Date.now(), bodies })
  bodies.catch(() => results.delete(key))
  return bodies
}
