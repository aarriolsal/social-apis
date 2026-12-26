// What's trending on X: its timelines by period, place and topic, the topics now and the categories.
import { TRENDING_CATEGORIES } from './categories'
import { bottomCursor, findTimeline, timelineTweets } from './map'
import { placeNames } from './places'
import type { XTimeline, XTimelineData } from './types'

export const mapTrending = ({
  period,
  language,
  place = null,
  topic = null,
  category = null,
  data,
}: {
  period: string
  language: string
  place?: string | null
  topic?: string | null
  category?: string | null
  data: XTimelineData
}) => ({
  period,
  language,
  place,
  topic,
  category,
  ...pageOf(findTimeline(data)),
})

// A page of a timeline: its posts, and the cursor of the next one (only while it brings posts).
const pageOf = (timeline: XTimeline | null) => {
  const posts = timelineTweets(timeline).posts
  return { posts, next_cursor: posts.length ? bottomCursor(timeline) : null }
}

export const mapTrendingPlaces = (language: string) => ({ places: placeNames(language) })

// The topics trending now (accountTrends.ts), in X's order, and its categories by name.
export const mapTrends = (data: { topics: string[]; categories: { id: string; name: string }[] }) => ({
  topics: [...new Set(data.topics)],
  categories: TRENDING_CATEGORIES.map((category) => ({
    id: category.id,
    name: category.name,
    known: data.categories.some((live) => live.id === category.id),
  })),
})

export const mapTrendingCategories = () => ({ categories: TRENDING_CATEGORIES.map(({ id, name }) => ({ id, name })) })
