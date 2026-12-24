import type { GraphqlQuery } from './client'

// Persisted queries the logged-out web uses (ids from its JS bundles / network traffic).
// Others in the bundles answer an empty 404 to guest tokens.
export const QUERIES = {
  USER: { name: 'UserByScreenName', id: 'gFItwaarqCVk6mXBeVywRA' },
  USER_POSTS: { name: 'UserOriginalsTimeline', id: '-TgDnk4KuUMkQhj6FHIA4A' },
  TWEET: { name: 'TweetResultByRestId', id: 'h5u2HWzTy1V4B0mVm3UK4w' },
  TWEET_DETAIL: { name: 'TweetDetail', id: 'aMV5g7x2zwGvrh_SXnJHgw' },
  COMMUNITY: { name: 'CommunityByRestId', id: 'ZSRAuAT87UKHndqCfX-L3g' },
  COMMUNITY_POSTS: { name: 'communityTimelineRankedQuery', id: 'j3Fy26auEFQ9yGF2_YQBgw' },
  COMMUNITY_MEDIA: { name: 'communityTimelineMediaQuery', id: 'HlGXOTuCJFxa17E0ln8gow' },
  USER_HIGHLIGHTS: { name: 'UserHighlightsTweets', id: 'Y5PoffjUWapGB4vJaL0kgA' },
  SEARCH: { name: 'SearchByRawQuery', id: '9-YiA0IE5vIPiTdQ1ZZgmA' },
  SEARCH_TYPEAHEAD: { name: 'globalSearchTypeaheadQuery', id: '8EkcHX2dTxcWwcO3P2m6Uw' },
  TRENDING: { name: 'GlobalTrendingTimelineLoggedOut', id: 'FpiS8b9fwz0rkb7FXFpzbg' },
  TRENDING_TOPIC: { name: 'GlobalTrendingSearchTimelineLoggedOut', id: 'GaKiwBq3XjrYa_lmTjWJlA' },
  // Logged in (account-profile.ts, account-replies.ts): the ids x.com uses with a session.
  ACCOUNT_USER_POSTS: { name: 'UserOriginalsTimeline', id: 'tIKhpcUoj-caiwnUT4AqPA' },
  ACCOUNT_USER_REPLIES: { name: 'UserRepliesTimeline', id: 'gUzThF26xtn1L3DCy4k5mA' },
  ACCOUNT_USER_REPOSTS: { name: 'UserRepostsTimeline', id: 'UBL0X8TdifhReNv49zQs9w' },
  ACCOUNT_USER_MEDIA: { name: 'UserPhotoTimeline', id: '2pYYeC3MBq5qhG_Xl6PsZw' },
  ACCOUNT_TWEET_DETAIL: { name: 'TweetDetail', id: 'TP7WLxSsT2ozgwTGQ-Kc1w' },
  // The account's home (account-home.ts): «Para ti» (what X recommends) and «Siguiendo».
  ACCOUNT_HOME: { name: 'HomeTimeline', id: 'mThLGG90Tf5JNnZzWnSdOQ' },
  ACCOUNT_HOME_LATEST: { name: 'HomeLatestTimelineQuery', id: 'HoCmoCmbDfQhD--MsysrVQ' },
  // Logged in only (account-trends.ts): the topics trending now in a country or category.
  GROK_TAGS: { name: 'GrokTags', id: 'fbdUMldqEPrFgd4gcYXLtg' },
  SPACE: { name: 'AudioSpaceById', id: 'gJTZ8exyBGdnOwFxCLTfBg' },
  ARTICLE: { name: 'articleReaderModeByTweetIdQuery', id: 'vk-C73ZCe7y96BHomXdp_A' },
  NBA_TEAMS: { name: 'NBATeams', id: 'MnUUaw-ck-smU3Q3vKtUdA' },
  NBA_SCHEDULE: { name: 'NBASchedule', id: '9K1Cipjhwc2bqJa0Dr68gg' },
  NFL_SCHEDULE: { name: 'NFLSchedule', id: 'eTwJZ3kyyCP-J-LgBhnShA' },
  NFL_STANDINGS: { name: 'NFLStandings', id: '1Ba8n4SS94Ux2Y025u_5vg' },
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

// The same flags as x.com sends them with a session (its profile tabs and conversations).
export const LOGGED_IN_TWEET_FLAGS = {
  ...TWEET_FLAGS,
  [pv('xclientsfeaturesappviewerisloggedin')]: true,
  [pv('xclientsfeaturestweetcomponentspostctapostctafetchenabled')]: true,
  [pv('brandpartnertaggingenabled')]: false,
}

export const USER_FLAGS = { ...LOGGED_OUT, [pv('xclientsfeaturesappviewercansendmoney')]: false }
export const COMMUNITY_FLAGS = LOGGED_OUT
