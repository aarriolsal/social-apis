import { Hono, type Context } from 'hono'
import { instagramCatalog } from './endpoints'
import {
  fetchLocation,
  fetchPopular,
  fetchPost,
  fetchProfile,
  fetchProfilePosts,
  fetchRelatedReels,
  fetchSimilarAccounts,
  popularSlug,
} from './fetch'
import {
  mapLocation,
  mapPopular,
  mapPost,
  mapProfile,
  mapProfilePosts,
  mapRelatedReels,
  mapSearchUsers,
  mapSimilarAccounts,
} from './map'
import { searchUserProfiles, searchUsers } from './search'

export const instagramRoutes = new Hono()

const wantsRaw = (context: Context) => ['1', 'true'].includes(context.req.query('raw') ?? '')

// The mapped JSON, the untouched Instagram data with ?raw=1, or a 404.
const respond = <T>(context: Context, data: T | null, map: (data: T) => unknown, notFound: string) => {
  if (data == null) return context.json({ error: notFound }, 404)
  return context.json(wantsRaw(context) ? data : map(data))
}

// Catalog of the endpoints below, used by the web's API explorer
instagramRoutes.get('/', (context) => context.json(instagramCatalog))

// Profile and latest posts (https://www.instagram.com/<username>/)
instagramRoutes.get('/users/:username', async (context) => {
  const data = await fetchProfile({ username: context.req.param('username') })
  return respond(context, data, mapProfile, 'User not found')
})

// Posts of a profile in batches of 12: without `after`, the first batch (as in the
// profile); with it, the batch after that cursor (`next_cursor` of the previous one)
instagramRoutes.get('/users/:username/posts', async (context) => {
  const username = context.req.param('username').replace(/^@/, '')
  const after = context.req.query('after')

  if (!after) {
    const data = await fetchProfile({ username })
    if (!data) return context.json({ error: 'User not found' }, 404)
    const timeline =
      data.posts?.xig_user_by_username?.polaris_ordered_timeline_connection ??
      data.profile.xig_user_by_username?.polaris_ordered_timeline_connection
    return respond(context, timeline ?? null, (connection) => mapProfilePosts({ username, connection }), 'User not found')
  }

  const connection = await fetchProfilePosts({ username, after })
  return respond(context, connection, (result) => mapProfilePosts({ username, connection: result }), 'User not found or invalid cursor')
})

// "Suggested for you" accounts of a profile
instagramRoutes.get('/users/:username/similar', async (context) => {
  const data = await fetchSimilarAccounts({ username: context.req.param('username') })
  return respond(context, data, mapSimilarAccounts, 'User not found')
})

// A post or reel (https://www.instagram.com/p/<code>/), by URL code or numeric id
instagramRoutes.get('/posts/:code', async (context) => {
  const data = await fetchPost({ code: context.req.param('code') })
  return respond(context, data, mapPost, 'Post not found')
})

// Reels after one, as the reel viewer chains them (same author first), 8 at a time
instagramRoutes.get('/posts/:code/related', async (context) => {
  const data = await fetchRelatedReels({ code: context.req.param('code'), after: context.req.query('after') })
  return respond(context, data, mapRelatedReels, 'Post not found or invalid cursor')
})

// A place and its top posts (https://www.instagram.com/explore/locations/<id>/)
instagramRoutes.get('/locations/:id', async (context) => {
  const data = await fetchLocation({ id: context.req.param('id') })
  return respond(context, data, mapLocation, 'Location not found')
})

// Top reels for a keyword (https://www.instagram.com/popular/<keyword>/)
instagramRoutes.get('/popular/:keyword', async (context) => {
  const keyword = popularSlug(context.req.param('keyword'))
  const data = await fetchPopular({ keyword })
  return respond(context, data, (result) => mapPopular({ keyword, data: result }), 'Keyword not found')
})

// Profiles by name or keyword (searched on Threads, which shares Instagram's accounts)
instagramRoutes.get('/search/users', async (context) => {
  const query = context.req.query('q')?.trim().replace(/^@/, '')
  if (!query) return context.json({ error: 'Missing q' }, 400)

  const response = await searchUsers({ query })
  return context.json(wantsRaw(context) ? response : mapSearchUsers({ query, profiles: searchUserProfiles(query, response) }))
})
