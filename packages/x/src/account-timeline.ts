// A profile's posts with the connected account: logged out X gives only the last 5, logged
// in its profile page goes on as it is scrolled. As the search (account-search.ts), it runs
// in the account's headless Chrome: the first page comes inside the profile's HTML (ssr.ts),
// each further one is a scroll that asks UserOriginalsTimeline, signed by X's own page.

import { AccountError, markExpired, withAccount } from '@social-apis/browser'
import { waitUntilLive } from './account-search'
import { X_BASE_URL } from './consts'
import { USERNAME_PATTERN } from './fetch'
import { bottomCursor, mapUserPosts } from './map'
import { ssrResponses } from './ssr'
import type { XUserPostsData } from './types'

const isTimelineCall = (url: string) => /\/graphql\/[^/]+\/UserOriginalsTimeline(\?|$)/.test(url)

// The pages loaded of each profile, while its tab stays open (see TaskOptions.tab): the
// next one is one more scroll there. Older than this, the profile is opened again.
const SESSION_MS = 10 * 60 * 1000
const MAX_REMEMBERED = 100
const sessions = new Map<string, { pages: XUserPostsData[]; at: number }>()

const hasMore = (data: XUserPostsData | undefined) => {
  const timeline = data?.user_result_by_screen_name?.result?.profile_user_originals_timeline?.timeline
  return Boolean(timeline && bottomCursor(timeline) && mapUserPosts({ username: '', sort: 'recent', data: data! }).posts.length)
}

// The answers with a profile's timeline in a captured body: the HTML's, or a call's.
const timelinesOf = (text: string): XUserPostsData[] => {
  let answers: unknown[]
  try {
    answers = text.trimStart().startsWith('<') ? ssrResponses(text) : [JSON.parse(text)]
  } catch {
    return []
  }
  return answers.flatMap((answer) => {
    const data = (answer as { data?: XUserPostsData }).data
    return data?.user_result_by_screen_name?.result?.profile_user_originals_timeline ? [data] : []
  })
}

// Page `wanted` (from 1) of a profile's posts, as its page shows them logged in.
export const fetchTimelineWithAccount = async ({ username, page: wanted }: { username: string; page: number }) => {
  if (!USERNAME_PATTERN.test(username)) return null
  const key = username.toLowerCase()
  const known = sessions.get(key)
  if (known && Date.now() - known.at < SESSION_MS && known.pages.length >= wanted) return known.pages[wanted - 1]

  return withAccount(
    'x',
    async (page, reused) => {
      let session = sessions.get(key)
      if (!reused || !session) {
        const captured = await page.capture(
          (url) => isTimelineCall(url) || url.split('?')[0].toLowerCase() === `${X_BASE_URL}/${key}`,
          async () => {
            await page.goto(`${X_BASE_URL}/${encodeURIComponent(username)}`)
            await waitUntilLive(page)
          },
          { raw: true },
        )
        const pages = captured.flatMap((item) => timelinesOf(String(item.body)))
        if (!pages.length) {
          if (/\/i\/flow\/login|onboarding|logout/.test(await page.url())) {
            markExpired('x')
            throw new AccountError('X logged this account out: connect it again', 'session_expired')
          }
          // No timeline: the profile doesn't exist, or it's protected / suspended.
          return null
        }
        session = { pages, at: Date.now() }
        sessions.delete(key)
        sessions.set(key, session)
        while (sessions.size > MAX_REMEMBERED) sessions.delete(sessions.keys().next().value!)
      }
      while (session.pages.length < wanted && hasMore(session.pages.at(-1))) {
        const captured = await page.capture(
          isTimelineCall,
          async () => {
            await page.evaluate('window.scrollTo(0, document.body.scrollHeight)')
          },
          { raw: true, expect: 1, timeoutMs: 10_000, settleMs: 1200 },
        )
        const more = captured.flatMap((item) => timelinesOf(String(item.body)))
        if (!more.length) break
        session.pages.push(...more)
      }
      session.at = Date.now()
      return session.pages[wanted - 1] ?? null
    },
    { tab: `x:@${key}` },
  )
}

// Whether the page after `page` can be asked for.
export const timelineHasMore = (data: XUserPostsData) => hasMore(data)
