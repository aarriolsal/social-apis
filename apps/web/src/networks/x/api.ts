import { enc } from '../../lib/api'

// Paths of its endpoints in the API server (apps/api), under /api/x.
export const xApi = {
  home: (feed: 'for-you' | 'following', cursor?: string | null) => `/api/x/home?feed=${feed}${cursor ? `&cursor=${enc(cursor)}` : ''}`,
  user: (username: string) => `/api/x/users/${enc(username)}`,
  userPosts: (username: string, sort: 'recent' | 'top' = 'recent') => `/api/x/users/${enc(username)}/posts?sort=${sort}`,
  // Need the account: a post's replies, and a profile's tabs, page after page.
  postReplies: (id: string, sort: 'relevance' | 'recent' | 'likes' = 'relevance', cursor?: string | null) =>
    `/api/x/posts/${enc(id)}/replies?sort=${sort}${cursor ? `&cursor=${enc(cursor)}` : ''}`,
  userTimeline: (username: string, tab: 'posts' | 'replies' | 'reposts' | 'media' = 'posts', cursor?: string | null) =>
    `/api/x/users/${enc(username)}/timeline?tab=${tab}${cursor ? `&cursor=${enc(cursor)}` : ''}`,
  post: (id: string) => `/api/x/posts/${enc(id)}`,
  subtitles: (id: string, media: number) => `/api/x/posts/${enc(id)}/subtitles?media=${media}`,
  subtitleFile: (id: string, media: number, language: string) => `/api/x/posts/${enc(id)}/subtitles/${enc(language)}?media=${media}`,
  community: (id: string) => `/api/x/communities/${enc(id)}`,
  communityPosts: (id: string) => `/api/x/communities/${enc(id)}/posts`,
  userHighlights: (username: string, cursor?: string) =>
    `/api/x/users/${enc(username)}/highlights${cursor ? `?cursor=${enc(cursor)}` : ''}`,
  trending: (
    period: 'day' | 'week' | 'month' = 'day',
    lang = 'es',
    {
      place,
      topic,
      category,
      cursor,
    }: { place?: string | null; topic?: string | null; category?: string | null; cursor?: string | null } = {},
  ) =>
    `/api/x/trending?period=${period}&lang=${enc(lang)}${place ? `&place=${enc(place)}` : ''}${topic ? `&topic=${enc(topic)}` : ''}${category ? `&category=${enc(category)}` : ''}${cursor ? `&cursor=${enc(cursor)}` : ''}`,
  trendingPlaces: () => '/api/x/trending/places',
  trendingCategories: () => '/api/x/trending/categories',
  // Needs the account: the topics trending now, worldwide or in a country and category.
  trends: ({ place, category }: { place?: string | null; category?: string | null } = {}) =>
    `/api/x/trends${place || category ? `?${new URLSearchParams({ ...(place ? { place } : {}), ...(category ? { category } : {}) })}` : ''}`,
  communityMedia: (id: string) => `/api/x/communities/${enc(id)}/media`,
  article: (postId: string) => `/api/x/posts/${enc(postId)}/article`,
  broadcast: (id: string) => `/api/x/broadcasts/${enc(id)}`,
  space: (id: string) => `/api/x/spaces/${enc(id)}`,
  nbaGames: () => '/api/x/sports/nba/games',
  nflGames: () => '/api/x/sports/nfl/games',
  nflStandings: () => '/api/x/sports/nfl/standings',
  searchUsers: (query: string) => `/api/x/search/users?q=${enc(query)}`,
  // Needs an X account connected in Accounts.
  search: (query: string, type: 'top' | 'latest' | 'people' | 'media' = 'top', cursor?: string) =>
    `/api/x/search?q=${enc(query)}&type=${type}${cursor ? `&cursor=${enc(cursor)}` : ''}`,
  // What x.com's search box suggests (with the account).
  searchSuggestions: (query: string) => `/api/x/search/suggestions?q=${enc(query)}`,
}
