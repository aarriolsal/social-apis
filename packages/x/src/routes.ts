import { Hono, type Context } from 'hono'
import { xCatalog } from './endpoints'
import {
  CURSOR_PATTERN,
  fetchArticle,
  fetchBroadcast,
  fetchCommunity,
  fetchCommunityMedia,
  fetchCommunityPosts,
  fetchNbaGames,
  fetchNflGames,
  fetchNflStandings,
  fetchSpace,
  fetchTrending,
  fetchTrendingTopic,
  fetchTweet,
  fetchUser,
  fetchUserHighlights,
  fetchUserPosts,
  POST_SORTS,
  TRENDING_LANGUAGES,
  TRENDING_PERIODS,
  type PostSort,
  type TrendingLanguage,
  type TrendingPeriod,
} from './fetch'
import { searchWithAccount, SEARCH_TYPES, type SearchType } from './account-search'
import {
  findTimeline,
  mapArticle,
  mapBroadcast,
  mapCommunity,
  mapCommunityMedia,
  mapCommunityPosts,
  mapNbaGames,
  mapNflGames,
  mapNflStandings,
  mapSearch,
  mapSearchUsers,
  mapSpace,
  mapTrending,
  mapTrendingPlaces,
  mapTweetPage,
  mapUser,
  mapUserHighlights,
  mapUserPosts,
} from './map'
import { TRENDING_PLACES } from './places'
import { searchUsers } from './search'

export const xRoutes = new Hono()

const wantsRaw = (context: Context) => ['1', 'true'].includes(context.req.query('raw') ?? '')

// The mapped JSON, the untouched X data with ?raw=1, or a 404.
const respond = <T>(context: Context, data: T | null, map: (data: T) => unknown, notFound: string) => {
  if (data == null) return context.json({ error: notFound }, 404)
  return context.json(wantsRaw(context) ? data : map(data))
}

// ?sort=recent|top (default `fallback`), or null when invalid.
const sortParam = (context: Context, fallback: PostSort): PostSort | null => {
  const sort = context.req.query('sort') || fallback
  return (POST_SORTS as readonly string[]).includes(sort) ? (sort as PostSort) : null
}

const badSort = (context: Context) => context.json({ error: `Invalid sort: use ${POST_SORTS.join(' or ')}` }, 400)

// Catalog of the endpoints below, used by the web's API explorer
xRoutes.get('/', (context) => context.json(xCatalog))

// Profile (https://x.com/<username>)
xRoutes.get('/users/:username', async (context) => {
  const data = await fetchUser({ username: context.req.param('username') })
  return respond(context, data, mapUser, 'User not found')
})

// Latest 5 original posts, or the 5 most liked (?sort=top), plus the pinned one
xRoutes.get('/users/:username/posts', async (context) => {
  const sort = sortParam(context, 'recent')
  if (!sort) return badSort(context)
  const username = context.req.param('username').replace(/^@/, '')
  const data = await fetchUserPosts({ username, sort })
  return respond(context, data, (result) => mapUserPosts({ username, sort, data: result }), 'User not found')
})

// Posts the profile highlights, 20 a page (?cursor= from next_cursor)
xRoutes.get('/users/:username/highlights', async (context) => {
  const username = context.req.param('username').replace(/^@/, '')
  const cursor = context.req.query('cursor') || undefined
  if (cursor && !CURSOR_PATTERN.test(cursor)) return context.json({ error: 'Invalid cursor' }, 400)
  const data = await fetchUserHighlights({ username, cursor })
  // An unknown user (or a bad cursor) has no timeline.
  if (data && !findTimeline(data)) return context.json({ error: 'User not found' }, 404)
  return respond(context, data, (result) => mapUserHighlights({ username, data: result }), 'User not found')
})

// What is trending on X (?period=day|week|month, ?lang=es|en|..., ?place=ES|US|..., ?topic=...)
xRoutes.get('/trending', async (context) => {
  const period = (context.req.query('period') || 'day') as TrendingPeriod
  const language = (context.req.query('lang') || 'es') as TrendingLanguage
  const place = context.req.query('place')?.toUpperCase() || null
  const topic = context.req.query('topic')?.trim().slice(0, 100) || null
  if (!TRENDING_PERIODS.includes(period)) return context.json({ error: `Invalid period: use ${TRENDING_PERIODS.join(', ')}` }, 400)
  if (!TRENDING_LANGUAGES.includes(language)) return context.json({ error: `Invalid lang: use ${TRENDING_LANGUAGES.join(', ')}` }, 400)
  if (place && !TRENDING_PLACES.some((item) => item.code === place)) return context.json({ error: 'Invalid place: see /trending/places' }, 400)
  if (place && topic) return context.json({ error: 'Use place or topic, not both' }, 400)
  const data = topic ? await fetchTrendingTopic({ period, language, topic }) : await fetchTrending({ period, language, place: place ?? undefined })
  return respond(context, data, (result) => mapTrending({ period, language, place, topic, data: result }), 'Nothing trending')
})

// Countries with their own trends (?lang= for their names)
xRoutes.get('/trending/places', (context) => context.json(mapTrendingPlaces(context.req.query('lang') || 'es')))

// A post (https://x.com/<user>/status/<id>) with its conversation
xRoutes.get('/posts/:id', async (context) => {
  const data = await fetchTweet({ id: context.req.param('id') })
  return respond(context, data, mapTweetPage, 'Post not found')
})

// Community (https://x.com/i/communities/<id>)
xRoutes.get('/communities/:id', async (context) => {
  const data = await fetchCommunity({ id: context.req.param('id') })
  return respond(context, data, mapCommunity, 'Community not found')
})

// The 20 featured posts of a community
xRoutes.get('/communities/:id/posts', async (context) => {
  const id = context.req.param('id')
  // Its posts only make sense if it exists (an unknown id gives an empty timeline).
  if (!(await fetchCommunity({ id }))) return context.json({ error: 'Community not found' }, 404)
  const data = await fetchCommunityPosts({ id })
  return respond(context, data, (result) => mapCommunityPosts({ id, data: result }), 'Community not found')
})

// A community's latest posts with photos or videos (one page: X gives no more logged out)
xRoutes.get('/communities/:id/media', async (context) => {
  const id = context.req.param('id')
  if (!(await fetchCommunity({ id }))) return context.json({ error: 'Community not found' }, 404)
  const data = await fetchCommunityMedia({ id })
  return respond(context, data, (result) => mapCommunityMedia({ id, data: result }), 'Community not found')
})

// The article a post publishes
xRoutes.get('/posts/:id/article', async (context) => {
  const data = await fetchArticle({ id: context.req.param('id') })
  return respond(context, data, mapArticle, 'This post has no article')
})

// A Space (https://x.com/i/spaces/<id>)
xRoutes.get('/spaces/:id', async (context) => {
  const data = await fetchSpace({ id: context.req.param('id') })
  return respond(context, data, mapSpace, 'Space not found')
})

// A live video (https://x.com/i/broadcasts/<id>), with a playlist to watch it
xRoutes.get('/broadcasts/:id', async (context) => {
  const data = await fetchBroadcast({ id: context.req.param('id') })
  return respond(context, data, mapBroadcast, 'Broadcast not found')
})

// Sports X follows: NBA and NFL games around today, NFL standings
xRoutes.get('/sports/nba/games', async (context) => respond(context, await fetchNbaGames(), mapNbaGames, 'No games'))
xRoutes.get('/sports/nfl/games', async (context) => respond(context, await fetchNflGames(), mapNflGames, 'No games'))
xRoutes.get('/sports/nfl/standings', async (context) => respond(context, await fetchNflStandings(), mapNflStandings, 'No standings'))

// Profiles whose @name is what was typed (X has no search without login)
xRoutes.get('/search/users', async (context) => {
  const query = context.req.query('q')?.trim()
  if (!query) return context.json({ error: 'Missing q' }, 400)
  const users = await searchUsers({ query })
  return context.json(wantsRaw(context) ? users : mapSearchUsers({ query, users }))
})

// Search posts or people (needs an X account connected in /api/accounts)
xRoutes.get('/search', async (context) => {
  const query = context.req.query('q')?.trim()
  if (!query) return context.json({ error: 'Missing q' }, 400)
  const type = (context.req.query('type') || 'top') as SearchType
  if (!SEARCH_TYPES.includes(type)) return context.json({ error: `Invalid type: use ${SEARCH_TYPES.join(', ')}` }, 400)
  const pages = Math.min(Math.max(Number(context.req.query('pages')) || 2, 1), 4)
  const bodies = await searchWithAccount({ query, type, pages })
  return context.json(wantsRaw(context) ? bodies : mapSearch({ query, type, bodies }))
})
