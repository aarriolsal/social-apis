// Global Trending with the connected account (see account-graphql.ts). Logged in, X gives
// what x.com/i/jf/global-trending/home shows: the topics trending now (GrokTags), for the
// whole world or a country and category, and trending posts that go on page after page
// (a cursor) and combine a country with a topic.

import { graphqlWithAccount } from './account-graphql'
import { TRENDING_CATEGORIES } from './categories'
import { TIME_FILTER, type TrendingLanguage, type TrendingPeriod } from './fetch'
import { placeId } from './places'
import { QUERIES, TWEET_FLAGS } from './queries'
import type { XTimelineData } from './types'

export type XTrendsData = { topics: string[]; categories: { id: string; name: string }[] }

// The topics trending now (in English, as x.com's Global Trending lists them).
export const fetchTrendsWithAccount = async ({
  place,
  category,
}: { place?: string; category?: string } = {}): Promise<XTrendsData | null> => {
  const data = await graphqlWithAccount<{ fetch_grok_tags_for_explore?: unknown }>(QUERIES.GROK_TAGS, {
    language: 'en',
    placeId: (place && placeId(place)) || null,
    topicId: category ?? null,
  })
  const topics = Array.isArray(data.fetch_grok_tags_for_explore)
    ? data.fetch_grok_tags_for_explore.filter((tag): tag is string => typeof tag === 'string')
    : []
  return topics.length ? { topics, categories: [...TRENDING_CATEGORIES] } : null
}

// One page of trending posts: a country, a category and/or a topic (`tag`), and `cursor`
// for the pages after the first.
export const fetchTrendingWithAccount = ({
  period,
  language,
  place,
  category,
  topic,
  cursor,
}: {
  period: TrendingPeriod
  language: TrendingLanguage
  place?: string
  category?: string
  topic?: string
  cursor?: string
}) =>
  graphqlWithAccount<XTimelineData>(
    QUERIES.TRENDING,
    {
      timeFilter: TIME_FILTER[period],
      count: 20,
      cursor: cursor ?? null,
      placeId: (place && placeId(place)) || null,
      tag: topic ?? null,
      topicId: category ?? null,
      ...TWEET_FLAGS,
    },
    { language },
  )
