// A post's replies with the connected account: logged out X shows only a few; logged in,
// its conversation goes on page after page (a cursor), in the order chosen (account-graphql.ts).

import { graphqlWithAccount } from './account-graphql'
import { QUERIES, LOGGED_IN_TWEET_FLAGS } from './queries'
import type { XTweetDetailData } from './types'

// x.com's «Relevantes / Recientes / Más gustados», as its rankingMode.
export const REPLY_SORTS = ['relevance', 'recent', 'likes'] as const
export type ReplySort = (typeof REPLY_SORTS)[number]
const RANKING: Record<ReplySort, string> = { relevance: 'Relevance', recent: 'Recency', likes: 'Likes' }

export const fetchRepliesWithAccount = async ({ id, cursor, sort }: { id: string; cursor?: string; sort: ReplySort }) => {
  const data = await graphqlWithAccount<XTweetDetailData>(QUERIES.ACCOUNT_TWEET_DETAIL, {
    focalTweetId: id,
    controllerData: null,
    rankingMode: RANKING[sort],
    referrer: null,
    ruxContext: null,
    withFocalTweet: true,
    withRuxInjections: false,
    ...(cursor ? { cursor } : {}),
    ...LOGGED_IN_TWEET_FLAGS,
  })
  return data.threaded_conversation_with_injections_v2 ? data : null
}
