import type { GraphqlQuery } from './client'

// Persisted queries the logged-out web uses (ids from its JS bundles / network traffic).
// Others in the bundles answer an empty 404 to guest tokens.
export const QUERIES = {
  USER: { name: 'UserByScreenName', id: 'GKel4CWaF_QgTXfO5guBEA' },
  USER_POSTS: { name: 'UserOriginalsTimeline', id: 'aU7x1A4h5OHsus85-Hjv_w' },
  TWEET: { name: 'TweetResultByRestId', id: 'tUvvDUpn1GKgBA9IWl6F_Q' },
  TWEET_DETAIL: { name: 'TweetDetail', id: 'EPqEz6z4WlUBptr1zuatYA' },
  COMMUNITY: { name: 'CommunityByRestId', id: 'ZSRAuAT87UKHndqCfX-L3g' },
  COMMUNITY_POSTS: { name: 'communityTimelineRankedQuery', id: 'OSEvRqm1Yi4bxHTZWXV2vQ' },
  USER_HIGHLIGHTS: { name: 'UserHighlightsTweets', id: 'IGfufZYEfWtZDVkL3nLEOQ' },
  TRENDING: { name: 'GlobalTrendingTimelineLoggedOut', id: 'kZ3DGKMYz5BQWIzZKeDNbA' },
} as const satisfies Record<string, GraphqlQuery>

const pv = (name: string) => `__relay_internal__pv__${name}relayprovider`

// Relay "provided variables": feature flags the web sends with every tweet query,
// with the values a logged-out visitor gets.
const LOGGED_OUT = { [pv('xclientsfeaturesappviewerisloggedin')]: false }

export const TWEET_FLAGS = {
  ...LOGGED_OUT,
  [pv('xclientsfeaturestweetcomponentssupplementaryframeenabled')]: false,
  [pv('replydownvoteenabled')]: false,
  [pv('xclientsfeaturestweetcomponentspostctapostctafetchenabled')]: false,
  [pv('xclientsfeaturestweetcomponentsgrokanalyzepost')]: true,
  [pv('xclientsfeaturestranslationgroktranslatedpostenabled')]: true,
  [pv('xclientsfeaturestranslationnoteautotranslationenabled')]: true,
  [pv('brandpartnerlabelenabled')]: false,
  [pv('brandpartnerreviewenabled')]: false,
  [pv('xclientsfeaturestweetcomponentsmediavideochaptersfetchenabled')]: false,
  [pv('composerv2enabled')]: false,
  [pv('xclientsfeaturestweetliveeventpostcontextliveeventpostcontextenabled')]: true,
  [pv('xclientsfeaturestweetsportspostcontextenabled')]: true,
  [pv('timelineuserbioautotranslation')]: true,
}

export const USER_FLAGS = { ...LOGGED_OUT, [pv('xclientsfeaturesappviewercansendmoney')]: false }
export const COMMUNITY_FLAGS = LOGGED_OUT
