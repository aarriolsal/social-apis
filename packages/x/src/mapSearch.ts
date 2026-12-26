// Search on X: its results (posts and people), the search box's suggestions and exact profiles.
import { rawData } from '@social-apis/core'
import { bottomCursor, findTimeline, instructionsOf, mapUser, mapUserRef, mapUserSummary, NOT_OURS, timelineTweets } from './map'
import type { XTimeline, XUserData, XUserResult } from './types'

// Profiles for a search (X has no logged-out search: these are exact @names that exist).
export const mapSearchUsers = ({ query, users }: { query: string; users: XUserData[] }) => ({
  query,
  profiles: users.map(mapUser),
})

// Profiles in a timeline (the "people" tab of a search).
export const timelineUsers = (timeline: XTimeline | null | undefined) => {
  const users: ReturnType<typeof mapUserSummary>[] = []
  for (const instruction of instructionsOf(timeline)) {
    for (const entry of instruction.entries ?? []) {
      if (NOT_OURS.test(entry.entry_id ?? '')) continue
      const items = rawData<{ items?: { item?: unknown }[] }>(entry.content).items
      for (const content of items ? items.map((item) => item.item) : [entry.content]) {
        const user = rawData<{ itemContent?: { user_results?: { result?: XUserResult | null } } } | undefined>(content)?.itemContent
          ?.user_results?.result
        if (user && mapUserRef(user) && !users.some((known) => known.id === user.rest_id)) users.push(mapUserSummary(user))
      }
    }
  }
  return users
}

// A page of search results: posts, or people for the people search.
export const mapSearch = ({ query, type, data }: { query: string; type: string; data: unknown }) => {
  const timeline = findTimeline(data)
  const posts = timelineTweets(timeline).posts
  const users = timelineUsers(timeline)
  return {
    query,
    type,
    source: 'account' as const,
    posts,
    users,
    next_cursor: posts.length || users.length ? bottomCursor(timeline) : null,
  }
}

type TypeaheadItem = { __typename?: string; query?: string; user_results?: { result?: XUserResult | null } }

// The suggestions of x.com's search box: searches to make, and profiles.
export const mapSearchSuggestions = ({ query, data }: { query: string; data: unknown }) => {
  const items =
    rawData<{ viewer?: { search_search_by_raw_query?: { global_search_typeahead?: { items?: TypeaheadItem[] } } } }>(data).viewer
      ?.search_search_by_raw_query?.global_search_typeahead?.items ?? []
  return {
    query,
    queries: [...new Set(items.flatMap((item) => (item.__typename === 'TypeaheadQuerySuggestionItem' && item.query ? [item.query] : [])))],
    users: items.flatMap((item) => {
      const user = item.user_results?.result
      return user && mapUserRef(user) ? [mapUserSummary(user)] : []
    }),
  }
}
