import { Hono, type Context } from 'hono'
import { fetchUserVideos, fetchVideoExtras, MAX_VIDEO_PAGE, searchWithAccount, SEARCH_TYPES, type SearchType } from './account'
import { tiktokCatalog } from './endpoints'
import { fetchCategories, fetchExplore, fetchLive, fetchUser, fetchVideo, fetchVideoMedia, USERNAME_PATTERN, VIDEO_ID_PATTERN } from './fetch'
import { mapCategories, mapComments, mapExplore, mapLive, mapRelated, mapSearch, mapUser, mapUserVideos, mapVideoPage } from './map'

export const tiktokRoutes = new Hono()

const wantsRaw = (context: Context) => ['1', 'true'].includes(context.req.query('raw') ?? '')

// The mapped JSON, the untouched TikTok data with ?raw=1, or a 404.
const respond = <T>(context: Context, data: T | null, map: (data: T) => unknown, notFound: string) => {
  if (data == null) return context.json({ error: notFound }, 404)
  if (wantsRaw(context)) return context.json(data as unknown)
  const mapped = map(data)
  return mapped == null ? context.json({ error: notFound }, 404) : context.json(mapped)
}

const username = (context: Context) => {
  const value = context.req.param('username').replace(/^@/, '')
  return USERNAME_PATTERN.test(value) ? value : null
}

const videoId = (context: Context) => {
  const value = context.req.param('id')
  return VIDEO_ID_PATTERN.test(value) ? value : null
}

// ?pages=1-3 (default 1), or null when invalid (search).
const pagesParam = (context: Context) => {
  const pages = Number(context.req.query('pages') || 1)
  return Number.isInteger(pages) && pages >= 1 && pages <= 3 ? pages : null
}

// Catalog of the endpoints below, used by the web's API explorer
tiktokRoutes.get('/', (context) => context.json(tiktokCatalog))

// Profile (https://www.tiktok.com/@<username>)
tiktokRoutes.get('/users/:username', async (context) => {
  const name = username(context)
  if (!name) return context.json({ error: 'Invalid username' }, 400)
  return respond(context, await fetchUser({ username: name }), mapUser, 'User not found')
})

// One page of the profile's videos, ?page=1.. (read in a headless Chrome: slower)
tiktokRoutes.get('/users/:username/videos', async (context) => {
  const name = username(context)
  const page = Number(context.req.query('page') || 1)
  if (!name) return context.json({ error: 'Invalid username' }, 400)
  if (!Number.isInteger(page) || page < 1 || page > MAX_VIDEO_PAGE) return context.json({ error: `Invalid page: use 1 to ${MAX_VIDEO_PAGE}` }, 400)
  // Checked first, so an unknown user does not start a Chrome.
  const user = await fetchUser({ username: name })
  if (!user) return context.json({ error: 'User not found' }, 404)
  const data = await fetchUserVideos({ username: name, page })
  return respond(context, data, (result) => mapUserVideos({ username: name, page, data: result }), 'User not found')
})

// A video (https://www.tiktok.com/@<user>/video/<id>)
tiktokRoutes.get('/videos/:id', async (context) => {
  const id = videoId(context)
  if (!id) return context.json({ error: 'Invalid video id' }, 400)
  return respond(context, await fetchVideo({ id }), mapVideoPage, 'Video not found')
})

// The video file, for the web's player (TikTok's files need its cookies and referer).
// Honours Range, so the player can seek.
const MEDIA_HEADERS = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'last-modified']

tiktokRoutes.get('/videos/:id/media', async (context) => {
  const id = videoId(context)
  if (!id) return context.json({ error: 'Invalid video id' }, 400)
  const response = await fetchVideoMedia({ id, range: context.req.header('range') ?? null })
  if (!response) return context.json({ error: 'Video not found' }, 404)
  if (!response.ok) {
    await response.body?.cancel()
    return context.json({ error: 'TikTok refused the video file', message: `HTTP ${response.status}` }, 502)
  }
  const headers = new Headers({ 'cache-control': 'private, max-age=600' })
  for (const name of MEDIA_HEADERS) {
    const value = response.headers.get(name)
    if (value) headers.set(name, value)
  }
  return new Response(response.body, { status: response.status, headers })
})

// Its first comments (headless Chrome)
tiktokRoutes.get('/videos/:id/comments', async (context) => {
  const id = videoId(context)
  if (!id) return context.json({ error: 'Invalid video id' }, 400)
  if (!(await fetchVideo({ id }))) return context.json({ error: 'Video not found' }, 404)
  const { comments } = await fetchVideoExtras({ id })
  return respond(context, comments, (pages) => mapComments({ id, pages }), 'Video not found')
})

// Related videos (headless Chrome)
tiktokRoutes.get('/videos/:id/related', async (context) => {
  const id = videoId(context)
  if (!id) return context.json({ error: 'Invalid video id' }, 400)
  if (!(await fetchVideo({ id }))) return context.json({ error: 'Video not found' }, 404)
  const { related } = await fetchVideoExtras({ id })
  return respond(context, related, (pages) => mapRelated({ id, pages }), 'Video not found')
})

// Explore's categories (https://www.tiktok.com/explore)
tiktokRoutes.get('/explore/categories', async (context) => respond(context, await fetchCategories(), mapCategories, 'No categories'))

// Popular videos of one category (?category= its id, 120 = all); each call brings new ones
tiktokRoutes.get('/explore', async (context) => {
  const category = Number(context.req.query('category') || 120)
  if (!Number.isInteger(category) || category < 100 || category > 999) return context.json({ error: 'Invalid category' }, 400)
  const data = await fetchExplore({ category })
  return respond(context, data, (result) => mapExplore({ category, data: result }), 'Unknown category')
})

// Lives in progress (https://www.tiktok.com/live)
tiktokRoutes.get('/live', async (context) => respond(context, await fetchLive(), mapLive, 'No lives'))

// Search videos or people (needs a TikTok account)
tiktokRoutes.get('/search', async (context) => {
  const query = context.req.query('q')?.trim() ?? ''
  const type = (context.req.query('type') || 'top') as SearchType
  const pages = pagesParam(context)
  if (!query || query.length > 100) return context.json({ error: 'Missing or too long q' }, 400)
  if (!SEARCH_TYPES.includes(type)) return context.json({ error: `Invalid type: use ${SEARCH_TYPES.join(', ')}` }, 400)
  if (!pages) return context.json({ error: 'Invalid pages: use 1 to 3' }, 400)
  const data = await searchWithAccount({ query, type, pages })
  return respond(context, data, (captured) => mapSearch({ query, type, pages: captured }), 'No results')
})
