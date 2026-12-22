// What TikTok only answers with its web's signatures (X-Bogus, X-Gnarly, msToken). It
// runs in a headless Chrome that opens the page like a person would and reads the answers
// of TikTok's own API, so the web itself signs its requests (see @social-apis/browser):
// - a profile's videos, comments and related videos: a visitor sees them, so an
//   anonymous Chrome does (or the TikTok account, when one is connected in "Cuentas");
// - search: only for a logged-in account.

import { AccountError, isConnected, markExpired, withAccount, withVisitor, type Page, type TaskOptions } from '@social-apis/browser'
import { TikTokApiError } from './client'
import { delegate, delegating } from './delegate'
import { TIKTOK_URL } from './consts'
import type { TikTokCommentList, TikTokItemList, TikTokSearchAnswer } from './types'

export const SEARCH_TYPES = ['top', 'videos', 'users'] as const
export type SearchType = (typeof SEARCH_TYPES)[number]

const SEARCH_PAGE: Record<SearchType, string> = { top: '/search', videos: '/search/video', users: '/search/user' }
const SEARCH_CALL: Record<SearchType, RegExp> = {
  top: /\/api\/search\/general\/full\//,
  videos: /\/api\/search\/item\/full\//,
  users: /\/api\/search\/user\/full\//,
}

// ---- Asking little and slowly: TikTok answers bursts of page loads with captchas ----

// Comments, related videos and searches already read are served from memory this long.
const RESULT_TTL_MS = 30 * 60 * 1000
// At least this long between two pages opened in Chrome (profiles, videos, searches).
const OPEN_GAP_MS = 6000
// After a captcha, that kind of request (profile videos, video pages or search) opens no
// page for this long: insisting only makes TikTok stricter. Meanwhile it gets the captcha
// error at once; the other kinds go on (TikTok often still answers them).
const CAPTCHA_PAUSE_MS = 10 * 60 * 1000

type Kind = 'videos' | 'video' | 'search'

const MAX_REMEMBERED = 200

let lastOpen = 0
const pausedUntil: Record<Kind, number> = { videos: 0, video: 0, search: 0 }

const CAPTCHA_MESSAGE = 'TikTok asked this server for a captcha: try again later'

const captchaError = (kind: Kind) =>
  new TikTokApiError(CAPTCHA_MESSAGE, 'captcha', Math.max(1, Math.ceil((pausedUntil[kind] - Date.now()) / 1000)))

const checkPause = (kind: Kind) => {
  if (Date.now() < pausedUntil[kind]) throw captchaError(kind)
}

// Waits until OPEN_GAP_MS passed since the last page opened; call it right before opening
// one. Tasks run one at a time per Chrome, so waiting here spaces them out.
const pace = async (kind: Kind) => {
  checkPause(kind)
  const wait = lastOpen + OPEN_GAP_MS - Date.now()
  if (wait > 0) await Bun.sleep(wait)
  checkPause(kind)
  lastOpen = Date.now()
}
const results = new Map<string, { at: number; data: Promise<unknown> }>()

// Only answers are kept: a failed load (an error) is retried on the next request.
const remember = <T>(kind: Kind, key: string, load: () => Promise<T>): Promise<T> => {
  const hit = results.get(key)
  if (hit && Date.now() - hit.at < RESULT_TTL_MS) return hit.data as Promise<T>
  checkPause(kind)
  const data = load()
  results.delete(key)
  results.set(key, { at: Date.now(), data })
  data.catch(() => results.delete(key))
  while (results.size > MAX_REMEMBERED) results.delete(results.keys().next().value!)
  return data
}

// The account's Chrome when one is connected, else the anonymous one.
const browse = <T>(work: (page: Page, account: boolean, reused: boolean) => Promise<T>, options?: TaskOptions) =>
  isConnected('tiktok')
    ? withAccount('tiktok', (page, reused) => work(page, true, reused), options)
    : withVisitor((page, reused) => work(page, false, reused), options)

// TikTok sent the account to its login: the session is gone.
const checkSession = async (page: Page) => {
  if (/\/login/.test(await page.url())) {
    markExpired('tiktok')
    throw new AccountError('TikTok logged this account out: connect it again', 'session_expired')
  }
}

const HAS_CAPTCHA = `Boolean(document.querySelector('[data-e2e^="captcha"], [id^="captcha-verify"], [id^="captcha_container"]'))`

// The page loaded but TikTok's API did not answer it: the account was logged out, TikTok
// asks for a captcha (never solved here), or it is slow.
const failed = async (page: Page, account: boolean, kind: Kind, what: string): Promise<never> => {
  if (account) await checkSession(page)
  if (await page.evaluate<boolean>(HAS_CAPTCHA).catch(() => false)) {
    pausedUntil[kind] = Date.now() + CAPTCHA_PAUSE_MS
    throw captchaError(kind)
  }
  throw new TikTokApiError(`TikTok did not load ${what}, try again`, 'rate_limited')
}

const scrollDown = (page: Page) => page.evaluate('window.scrollTo(0, document.body.scrollHeight)')

const isVideoList = (url: string) => /\/api\/post\/item_list\//.test(url)

export const MAX_VIDEO_PAGE = 20
// The pages of a profile's videos loaded so far: served from memory this long. More pages
// scroll the profile's tab while it stays open (5 min), else open the profile again.
const SESSION_MS = 30 * 60 * 1000
const sessions = new Map<string, { pages: TikTokItemList[]; at: number }>()

const pageHasMore = (list: TikTokItemList | undefined) => Boolean(list?.hasMore ?? list?.has_more)

// Page `wanted` (from 1) of a profile's videos, as the web loads them while scrolling. The
// profile's tab stays open a few minutes, so the next page is one more scroll in it
// instead of opening the profile again (which TikTok answers with captchas sooner).
export const fetchUserVideos = async ({ username, page: wanted }: { username: string; page: number }): Promise<TikTokItemList> => {
  if (delegating()) {
    const data = await delegate<TikTokItemList>(`/users/${encodeURIComponent(username)}/videos?page=${wanted}`)
    if (!data) throw new TikTokApiError(`TikTok did not load the videos of @${username}`)
    return data
  }
  const key = username.toLowerCase()
  const known = sessions.get(key)
  if (known && Date.now() - known.at < SESSION_MS && known.pages.length >= wanted) return known.pages[wanted - 1]
  checkPause('videos')

  return browse(
    async (page, account, reused) => {
      let session = sessions.get(key)
      if (!reused || !session) {
        // A new tab (or the list is gone): open the profile.
        await pace('videos')
        const captured = await page.capture(isVideoList, () => page.goto(`${TIKTOK_URL}/@${encodeURIComponent(username)}`), {
          expect: 1,
          timeoutMs: 15_000,
        })
        if (!captured.length) return failed(page, account, 'videos', `the videos of @${username}`)
        session = { pages: captured.map((item) => item.body as TikTokItemList), at: Date.now() }
        sessions.delete(key)
        sessions.set(key, session)
        while (sessions.size > MAX_REMEMBERED) sessions.delete(sessions.keys().next().value!)
      }
      while (session.pages.length < wanted && pageHasMore(session.pages.at(-1))) {
        checkPause('videos')
        const captured = await page.capture(isVideoList, async () => void (await scrollDown(page)), { expect: 1, timeoutMs: 12_000 })
        if (!captured.length) return failed(page, account, 'videos', `more videos of @${username}`)
        session.pages.push(...captured.map((item) => item.body as TikTokItemList))
      }
      session.at = Date.now()
      return session.pages[wanted - 1] ?? { itemList: [], hasMore: false }
    },
    { tab: `tiktok:@${key}` },
  )
}

// One visit to the video page: the related videos load with it, the first comments when
// its comment button is pressed.
export const fetchVideoExtras = async ({ id }: { id: string }) => {
  if (delegating()) {
    // Both come from one visit there: the second is answered from its memory.
    const comments = (await delegate<TikTokCommentList[]>(`/videos/${id}/comments`)) ?? []
    const related = (await delegate<TikTokItemList[]>(`/videos/${id}/related`)) ?? []
    return { comments, related }
  }
  return videoExtrasHere({ id })
}

const videoExtrasHere = ({ id }: { id: string }) =>
  remember('video', `extras:${id}`, () =>
    browse(async (page, account) => {
      await pace('video')
      const captured = await page.capture(
        (url) => /\/api\/(comment\/list|related\/item_list)\//.test(url),
        async () => {
          await page.goto(`${TIKTOK_URL}/@/video/${id}`)
          // The button appears once the player has loaded.
          for (let waited = 0; waited < 10_000; waited += 500) {
            const clicked = await page.evaluate<boolean>(
              `(() => { const icon = document.querySelector('[data-e2e="comment-icon"]'); if (!icon) return false; (icon.closest('button') ?? icon).click(); return true })()`,
            )
            if (clicked) break
            await Bun.sleep(500)
          }
        },
        // The related videos and the comments (a video with comments turned off ends at the timeout).
        { expect: 2, timeoutMs: 15_000 },
      )
      if (!captured.length) return failed(page, account, 'video', 'this video')
      return {
        comments: captured.filter((item) => item.url.includes('/comment/list/')).map((item) => item.body as TikTokCommentList),
        related: captured.filter((item) => item.url.includes('/related/item_list/')).map((item) => item.body as TikTokItemList),
      }
    }),
  )

// Needs the TikTok account: logged out, TikTok's search answers with an error page.
export const searchWithAccount = async ({ query, type, pages = 1 }: { query: string; type: SearchType; pages?: number }) => {
  if (delegating()) {
    return (await delegate<TikTokSearchAnswer[]>(`/search?q=${encodeURIComponent(query)}&type=${type}&pages=${pages}`)) ?? []
  }
  return searchHere({ query, type, pages })
}

const searchHere = ({ query, type, pages = 1 }: { query: string; type: SearchType; pages?: number }) =>
  remember('search', `search:${type}:${pages}:${query}`, () =>
    withAccount('tiktok', async (page) => {
      await pace('search')
      const captured = await page.capture(
        (url) => SEARCH_CALL[type].test(url),
        async () => {
          await page.goto(`${TIKTOK_URL}${SEARCH_PAGE[type]}?q=${encodeURIComponent(query)}`)
          for (let loaded = 1; loaded < pages; loaded++) {
            await Bun.sleep(2000)
            await scrollDown(page)
          }
        },
        { expect: 1 },
      )
      if (!captured.length) return failed(page, true, 'search', 'the search')
      return captured.map((item) => item.body as TikTokSearchAnswer)
    }),
  )
