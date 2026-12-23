import { graphql, rest } from './client'
import { placeId } from './places'
import { COMMUNITY_FLAGS, QUERIES, TWEET_FLAGS, USER_FLAGS } from './queries'
import type {
  XArticleData,
  XBroadcastShow,
  XCommunityData,
  XCommunityPostsData,
  XLiveStream,
  XNbaScheduleData,
  XNbaTeamsData,
  XNflScheduleData,
  XNflStandingsData,
  XSpaceData,
  XTimelineData,
  XTweetData,
  XTweetDetailData,
  XUserData,
  XUserPostsData,
} from './types'

export const USERNAME_PATTERN = /^[A-Za-z0-9_]{1,15}$/
export const ID_PATTERN = /^\d{1,25}$/

export const POST_SORTS = ['recent', 'top'] as const
export type PostSort = (typeof POST_SORTS)[number]

const cleanUsername = (username: string) => username.trim().replace(/^@/, '')

// Profile (https://x.com/<username>). null when it does not exist.
export const fetchUser = async ({ username }: { username: string }) => {
  const name = cleanUsername(username)
  if (!USERNAME_PATTERN.test(name)) return null
  const data = await graphql<XUserData>(QUERIES.USER, { screenName: name, withIdentity: true, ...USER_FLAGS })
  return data.user_result_by_screen_name?.result?.__typename === 'User' ? data : null
}

// Posts of a profile as a logged-out visitor sees them: its latest 5 original posts
// (`recent`) or its 5 most liked (`top`), plus the pinned one. X gives no more.
export const fetchUserPosts = async ({ username, sort = 'recent' }: { username: string; sort?: PostSort }) => {
  const name = cleanUsername(username)
  if (!USERNAME_PATTERN.test(name)) return null
  const data = await graphql<XUserPostsData>(QUERIES.USER_POSTS, {
    screenName: name,
    count: 20,
    cursor: null,
    sortByMostLiked: sort === 'top' ? true : null,
    ...TWEET_FLAGS,
  })
  return data.user_result_by_screen_name?.result?.profile_user_originals_timeline ? data : null
}

// A post (https://x.com/<user>/status/<id>) and its conversation: the posts it replies
// to and the few replies X shows logged out. The conversation is an extra: if X
// refuses it, the post still comes.
export const fetchTweet = async ({ id }: { id: string }) => {
  if (!ID_PATTERN.test(id)) return null
  const [tweet, detail] = await Promise.all([
    graphql<XTweetData>(QUERIES.TWEET, { restId: id, withFocalTweet: true, ...TWEET_FLAGS }),
    graphql<XTweetDetailData>(QUERIES.TWEET_DETAIL, {
      cursor: null,
      focalTweetId: id,
      rankingMode: null,
      referrer: null,
      ruxContext: null,
      withFocalTweet: true,
      withRuxInjections: null,
      ...TWEET_FLAGS,
    }).catch(() => null),
  ])
  return tweet.tweet_result_by_rest_id?.result ? { tweet, detail } : null
}

// Community (https://x.com/i/communities/<id>): name, rules, members...
export const fetchCommunity = async ({ id }: { id: string }) => {
  if (!ID_PATTERN.test(id)) return null
  const data = await graphql<XCommunityData>(QUERIES.COMMUNITY, { communityId: id, ...COMMUNITY_FLAGS })
  return data.community_results_by_rest_id?.result?.__typename === 'Community' ? data : null
}

// The 20 featured (most liked) posts of a community. Logged out X gives no more: its
// "latest" timeline (communityTimelineQuery) comes empty, and this one ignores
// rankingMode: Recency.
export const fetchCommunityPosts = ({ id }: { id: string }) => {
  if (!ID_PATTERN.test(id)) return Promise.resolve(null)
  return graphql<XCommunityPostsData>(QUERIES.COMMUNITY_POSTS, {
    communityId: id,
    count: 20,
    cursor: null,
    rankingMode: 'Likes',
    displayLocation: 'Community',
    ...TWEET_FLAGS,
  })
}

// A cursor X gave for a timeline's next page (opaque, base64-like).
export const CURSOR_PATTERN = /^[A-Za-z0-9+/=_-]{1,500}$/

// The posts a profile highlights (https://x.com/<username>/highlights), 20 a page. The
// web asks to log in for this tab, but X answers it logged out.
export const fetchUserHighlights = async ({ username, cursor }: { username: string; cursor?: string }) => {
  const name = cleanUsername(username)
  if (!USERNAME_PATTERN.test(name) || (cursor && !CURSOR_PATTERN.test(cursor))) return null
  return graphql<XTimelineData>(QUERIES.USER_HIGHLIGHTS, {
    screenName: name,
    count: 20,
    cursor: cursor ?? null,
    sortByMostLiked: null,
    ...TWEET_FLAGS,
  })
}

// What X shows trending to logged-out visitors: about 25 posts of the last day, week or
// month, for the language asked (it also picks the region's posts).
export const TRENDING_PERIODS = ['day', 'week', 'month'] as const
export type TrendingPeriod = (typeof TRENDING_PERIODS)[number]
export const TRENDING_LANGUAGES = ['es', 'en', 'pt', 'fr', 'de', 'it', 'ja'] as const
export type TrendingLanguage = (typeof TRENDING_LANGUAGES)[number]

export const TIME_FILTER: Record<TrendingPeriod, string> = { day: 'Day', week: 'Week', month: 'Month' }

// `place`: a country of ./places (its trends instead of the language's region).
// `category`: one of Global Trending's (categories.ts), as X's topicId.
export const fetchTrending = ({
  period,
  language,
  place,
  category,
}: {
  period: TrendingPeriod
  language: TrendingLanguage
  place?: string
  category?: string
}) =>
  graphql<XTimelineData>(
    QUERIES.TRENDING,
    {
      timeFilter: TIME_FILTER[period],
      count: 20,
      cursor: null,
      placeId: (place && placeId(place)) || null,
      tag: null,
      topicId: category ?? null,
      ...TWEET_FLAGS,
    },
    { language },
  )

// Trending posts about a topic (a word or #tag): what the web shows when a trend is opened.
export const fetchTrendingTopic = ({ period, language, topic }: { period: TrendingPeriod; language: TrendingLanguage; topic: string }) =>
  graphql<XTimelineData>(
    QUERIES.TRENDING_TOPIC,
    { timeFilter: TIME_FILTER[period], count: 20, cursor: null, tag: topic, ...TWEET_FLAGS },
    { language },
  )

// A community's latest posts with photos or videos (its "Media" tab): up to 30, and logged
// out X gives no cursor for more.
export const fetchCommunityMedia = ({ id }: { id: string }) => {
  if (!ID_PATTERN.test(id)) return Promise.resolve(null)
  return graphql<XTimelineData>(QUERIES.COMMUNITY_MEDIA, { communityId: id, count: 30, cursor: null, ...TWEET_FLAGS })
}

// Ids of spaces (/i/spaces/<id>) and live videos (/i/broadcasts/<id>).
export const BROADCAST_ID_PATTERN = /^[A-Za-z0-9]{8,20}$/

// A Space (live audio, https://x.com/i/spaces/<id>): title, state, host, speakers, listeners.
export const fetchSpace = async ({ id }: { id: string }) => {
  if (!BROADCAST_ID_PATTERN.test(id)) return null
  const data = await graphql<XSpaceData>(QUERIES.SPACE, { spaceId: id, ...TWEET_FLAGS, ...USER_FLAGS })
  return data.audio_space_by_rest_id?.metadata ? data : null
}

// A live video (https://x.com/i/broadcasts/<id>), live or recorded, and where to play it
// (an HLS playlist the browser can play; it needs no cookies).
export const fetchBroadcast = async ({ id }: { id: string }) => {
  if (!BROADCAST_ID_PATTERN.test(id)) return null
  const shown = await rest<XBroadcastShow>(`/1.1/broadcasts/show.json?ids=${id}&include_events=false`)
  const broadcast = shown.broadcasts?.[id]
  if (!broadcast?.media_key) return null
  const stream = await rest<XLiveStream>(`/1.1/live_video_stream/status/${broadcast.media_key}`).catch(() => null)
  return { broadcast, stream }
}

// The article a post publishes (https://x.com/i/article/...): title, cover and its text.
export const fetchArticle = async ({ id }: { id: string }) => {
  if (!ID_PATTERN.test(id)) return null
  const data = await graphql<XArticleData>(QUERIES.ARTICLE, { restId: id, ...TWEET_FLAGS, ...USER_FLAGS })
  return data.tweet_result_by_rest_id?.result?.article?.article_results?.result ? data : null
}

// Sports X follows logged out: NBA and NFL games of a few days around today, NFL standings.
const DAY_MS = 86_400_000
export const fetchNbaGames = async () => {
  const now = Date.now()
  const [data, teams] = await Promise.all([
    graphql<XNbaScheduleData>(QUERIES.NBA_SCHEDULE, { start_ms: now - DAY_MS, end_ms: now + 3 * DAY_MS, limit: 60 }),
    // Only for the logos.
    graphql<XNbaTeamsData>(QUERIES.NBA_TEAMS, {}).catch(() => null),
  ])
  return { data, teams }
}
export const fetchNflGames = () => {
  const now = Date.now()
  return graphql<XNflScheduleData>(QUERIES.NFL_SCHEDULE, { start_time: now - 4 * DAY_MS, end_time: now + 7 * DAY_MS, includeOdds: false })
}
export const fetchNflStandings = () => graphql<XNflStandingsData>(QUERIES.NFL_STANDINGS, {})
