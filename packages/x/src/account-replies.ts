// A post's replies with the connected account: logged out X shows only a few, logged in its
// page goes on as it is scrolled. As the profile (account-timeline.ts), it runs in the
// account's headless Chrome: the first replies come inside the post's HTML (ssr.ts), each
// further page is a scroll that asks TweetDetail, signed by X's own page.

import { AccountError, markExpired, withAccount, type Page } from '@social-apis/browser'
import { waitUntilLive } from './account-search'
import { X_BASE_URL } from './consts'
import { ID_PATTERN } from './fetch'
import { ssrResponses } from './ssr'
import type { XTweetDetailData } from './types'

const isRepliesCall = (url: string) => /\/graphql\/[^/]+\/TweetDetail(\?|$)/.test(url)

// The pages loaded of each post, while its tab stays open (see TaskOptions.tab).
const SESSION_MS = 10 * 60 * 1000
const MAX_REMEMBERED = 100
const sessions = new Map<string, { pages: XTweetDetailData[]; at: number }>()

// X ends a page that has more with a «Bottom» cursor (in its conversation entries).
const hasMore = (data: XTweetDetailData | undefined) =>
  /"cursor_?[tT]ype":"Bottom"/.test(JSON.stringify(data?.threaded_conversation_with_injections_v2 ?? null))

const conversationsOf = (text: string): XTweetDetailData[] => {
  let answers: unknown[]
  try {
    answers = text.trimStart().startsWith('<') ? ssrResponses(text) : [JSON.parse(text)]
  } catch {
    return []
  }
  return answers.flatMap((answer) => {
    const data = (answer as { data?: XTweetDetailData }).data
    return data?.threaded_conversation_with_injections_v2 ? [data] : []
  })
}

// One more page: a scroll to the bottom, or the «Show more replies» button when X shows it.
const loadMore = async (page: Page) => {
  for (const action of [
    'window.scrollTo(0, document.body.scrollHeight)',
    `[...document.querySelectorAll('button, [role=button]')].find((b) => /show (more|additional|probable spam)|mostrar más/i.test(b.textContent ?? ''))?.click()`,
  ]) {
    const captured = await page.capture(isRepliesCall, () => page.evaluate(action), {
      raw: true,
      expect: 1,
      timeoutMs: 8000,
      settleMs: 1200,
    })
    const more = captured.flatMap((item) => conversationsOf(String(item.body)))
    if (more.length) return more
  }
  return []
}

// Page `wanted` (from 1) of a post's conversation, as its page shows it logged in.
export const fetchRepliesWithAccount = async ({ id, page: wanted }: { id: string; page: number }) => {
  if (!ID_PATTERN.test(id)) return null
  const known = sessions.get(id)
  if (known && Date.now() - known.at < SESSION_MS && known.pages.length >= wanted) return known.pages[wanted - 1]

  return withAccount(
    'x',
    async (page, reused) => {
      let session = sessions.get(id)
      if (!reused || !session) {
        const captured = await page.capture(
          (url) => isRepliesCall(url) || url.split('?')[0].endsWith(`/status/${id}`),
          async () => {
            await page.goto(`${X_BASE_URL}/i/status/${id}`)
            await waitUntilLive(page)
          },
          { raw: true },
        )
        const pages = captured.flatMap((item) => conversationsOf(String(item.body)))
        if (!pages.length) {
          if (/\/i\/flow\/login|onboarding|logout/.test(await page.url())) {
            markExpired('x')
            throw new AccountError('X logged this account out: connect it again', 'session_expired')
          }
          return null
        }
        session = { pages, at: Date.now() }
        sessions.delete(id)
        sessions.set(id, session)
        while (sessions.size > MAX_REMEMBERED) sessions.delete(sessions.keys().next().value!)
      }
      while (session.pages.length < wanted && hasMore(session.pages.at(-1))) {
        const more = await loadMore(page)
        if (!more.length) break
        session.pages.push(...more)
      }
      session.at = Date.now()
      return session.pages[wanted - 1] ?? null
    },
    { tab: `x:status:${id}` },
  )
}

// Whether the page after `page` can be asked for.
export const repliesHaveMore = (data: XTweetDetailData) => hasMore(data)
