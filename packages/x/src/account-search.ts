// Searching X needs a logged-in account (see @social-apis/browser). The search runs in
// the account's headless Chrome: it opens x.com/search like a person would and reads
// the answer of X's own API, so X's client signs the request (x-client-transaction-id).

import { AccountError, markExpired, withAccount, type Page } from '@social-apis/browser'
import { ssrResponses } from './ssr'
import { createCache } from '@social-apis/core/server'
import { X_BASE_URL } from './consts'

export const SEARCH_TYPES = ['top', 'latest', 'people', 'media'] as const
export type SearchType = (typeof SEARCH_TYPES)[number]

const FILTER: Record<SearchType, string> = { top: '', latest: '&f=live', people: '&f=user', media: '&f=media' }

// The search's GraphQL calls (SearchByRawQuery, before SearchTimeline), and the search
// page itself: its first page of results comes inside the HTML (see ssr.ts).
const isSearchCall = (url: string) => /\/graphql\/[^/]+\/[^/?]*search[^/?]*(\?|$)/i.test(url)
const isSearchPage = (url: string) => /^https:\/\/(?:x|twitter)\.com\/search\?/.test(url)

// Each captured body as answers: the JSON of a call, or those in the page's HTML.
const answersOf = (text: string): unknown[] => {
  if (!text.trimStart().startsWith('<')) {
    try {
      return [JSON.parse(text)]
    } catch {
      return []
    }
  }
  return ssrResponses(text).filter((answer) => /search/i.test(Object.keys((answer as { data?: object }).data ?? {}).join()))
}

// Waits (up to `ms`) until the page is live: scrolling before does nothing. The new web
// keeps `$_TSR` while hydrating and removes it once done.
const READY = `window.$_TSR ? window.$_TSR.hydrated === true : document.readyState === 'complete'`
export const waitUntilLive = async (page: Page, ms = 8000) => {
  for (const started = Date.now(); Date.now() - started < ms; await Bun.sleep(250)) {
    if (await page.evaluate<boolean>(READY).catch(() => false)) return
  }
}

// Searches already made, for a couple of minutes.
const results = createCache({ ttlMs: 2 * 60 * 1000, size: 100 })

// `pages`: how many result pages to load (each further one is a scroll, as in the web).
export const searchWithAccount = ({ query, type, pages = 2 }: { query: string; type: SearchType; pages?: number }) => {
  return results.get(`${type}:${pages}:${query}`, () => search({ query, type, pages }))
}

const search = ({ query, type, pages }: { query: string; type: SearchType; pages: number }) =>
  withAccount('x', async (page) => {
    const url = `${X_BASE_URL}/search?q=${encodeURIComponent(query)}&src=typed_query${FILTER[type]}`
    const captured = await page.capture(
      (address) => isSearchCall(address) || isSearchPage(address),
      async () => {
        // Each scroll loads one more page: the next one waits for it (or gives up).
        let loadedMore = 0
        const stopResponses = page.on('Network.responseReceived', (params) => {
          if (isSearchCall((params.response as { url: string }).url)) loadedMore++
        })
        try {
          await page.goto(url)
          await waitUntilLive(page)
          for (let loaded = 1; loaded < pages; loaded++) {
            const before = loadedMore
            // A second try a bit higher up, if the first scroll loaded nothing.
            for (let attempt = 0; attempt < 2 && loadedMore === before; attempt++) {
              await page.evaluate(`window.scrollTo(0, document.body.scrollHeight - ${attempt * 600})`)
              for (const started = Date.now(); loadedMore === before && Date.now() - started < 4000;) await Bun.sleep(200)
            }
            if (loadedMore === before) break
            // Its results drawn, so the next scroll reaches further down.
            await Bun.sleep(800)
          }
        } finally {
          stopResponses()
        }
      },
      { raw: true },
    )
    const bodies = captured.flatMap((item) => answersOf(String(item.body)))
    if (!bodies.length && /\/i\/flow\/login|onboarding|logout/.test(await page.url())) {
      markExpired('x')
      throw new AccountError('X logged this account out: connect it again', 'session_expired')
    }
    return bodies
  })
