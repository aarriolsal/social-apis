// The connected account's home, as x.com/home asks it: «Para ti» (HomeTimeline, what X
// recommends to the account) and «Siguiendo» (HomeLatestTimelineQuery, the accounts it
// follows, newest first), 20 at a time with a cursor. Only with the account: logged out X has
// no home.

import { graphqlWithAccount } from './account-graphql'
import { LOGGED_IN_TWEET_FLAGS, QUERIES } from './queries'

export const HOME_FEEDS = ['for-you', 'following'] as const
export type HomeFeed = (typeof HOME_FEEDS)[number]

export const fetchHomeWithAccount = ({ feed, cursor }: { feed: HomeFeed; cursor?: string }) =>
  feed === 'for-you'
    ? graphqlWithAccount<unknown>(
        QUERIES.ACCOUNT_HOME,
        {
          count: 20,
          cursor: cursor ?? null,
          requestContext: cursor ? null : 'launch',
          seenTweetIds: null,
          tag: null,
          topicIds: null,
          ...LOGGED_IN_TWEET_FLAGS,
        },
        { post: true },
      )
    : graphqlWithAccount<unknown>(
        QUERIES.ACCOUNT_HOME_LATEST,
        {
          count: 20,
          cursor: cursor ?? null,
          enableRanking: false,
          requestContext: cursor ? null : 'launch',
          seenTweetIds: [],
          ...LOGGED_IN_TWEET_FLAGS,
        },
        { post: true },
      )
