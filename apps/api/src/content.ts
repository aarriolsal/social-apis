// Search over the content kept from every network (packages/db): /api/content/*. Shared by
// every user. Each day, what nobody has seen for CONTENT_RETENTION_DAYS is removed.

import { Hono, type Context } from 'hono'
import {
  contentStats,
  postStats,
  profileHistory,
  pruneContent,
  searchPosts,
  searchProfiles,
  topHashtags,
  type PostSearch,
} from '@social-apis/db'
import { log } from '@social-apis/runtime'
import { config } from './config'
import { currentDatabase } from './library'

const RETENTION_DAYS = config.contentRetentionDays
const DAY_MS = 24 * 60 * 60 * 1000

const unavailable = (context: Context) =>
  context.json({ error: 'database_unavailable', message: 'No database (or not answering yet)' }, 503)

const DATE = /^\d{4}-\d{2}-\d{2}$/
const dateParam = (value: string | undefined) => (value && DATE.test(value) ? value : null)
const intParam = (value: string | undefined, fallback: number) => {
  const number = Number(value)
  return Number.isInteger(number) && number >= 0 ? number : fallback
}
const network = (value: string | undefined) => (value && /^[a-z0-9-]{1,40}$/.test(value) ? value : null)

// Where posts can have been kept from (post_sources' kinds).
const ORIGINS = ['trend', 'search', 'tag', 'place', 'community', 'story']

export const contentRoutes = new Hono()

// Posts kept: ?q= (words, "phrase", or, -without, #tag), &network=, &author=,
// &hashtag=a,b (with &hashtag_mode=any|all), &origin=trend|search|tag|place|community|story, &from=&to= (YYYY-MM-DD, published), &seen_from= (YYYY-MM-DD, last seen), &media=1,
// &deleted=1 (only those found deleted), &sort=date|relevance|popular (most viewed), &limit=, &offset=
const searchOf = (query: Record<string, string>): PostSearch => ({
  query: query.q,
  network: network(query.network),
  author: query.author?.replace(/^@/, '') || null,
  hashtag: query.hashtag ? query.hashtag.split(',').filter(Boolean) : null,
  hashtagMode: query.hashtag_mode === 'all' ? 'all' : 'any',
  origin: ORIGINS.includes(query.origin) ? query.origin : null,
  from: dateParam(query.from),
  seenFrom: dateParam(query.seen_from),
  to: dateParam(query.to),
  withMedia: query.media === '1',
  deleted: query.deleted === '1',
  sort: query.sort === 'relevance' || query.sort === 'popular' ? query.sort : 'date',
  limit: intParam(query.limit, 20),
  offset: intParam(query.offset, 0),
})

contentRoutes.get('/search', async (context) => {
  const db = currentDatabase()
  if (!db) return unavailable(context)
  const query = context.req.query()
  if ((query.q?.length ?? 0) > 200) return context.json({ error: 'Invalid q: at most 200 characters' }, 400)
  return context.json(await searchPosts(db, searchOf(query)))
})

// What the posts of a search add up to (a topic of the collection page), with the same
// filters as /search: total, today, this week, per day (the last 14), by network and the
// authors with most.
contentRoutes.get('/search/stats', async (context) => {
  const db = currentDatabase()
  if (!db) return unavailable(context)
  const query = context.req.query()
  if (!query.q?.trim() || query.q.length > 200) return context.json({ error: 'Invalid q' }, 400)
  return context.json(await postStats(db, searchOf(query)))
})

// Profiles kept whose @name or name look like ?q= (&network=).
contentRoutes.get('/profiles', async (context) => {
  const db = currentDatabase()
  if (!db) return unavailable(context)
  const q = context.req.query('q')?.trim()
  if (!q || q.length > 100) return context.json({ error: 'Invalid q' }, 400)
  return context.json(
    await searchProfiles(db, q, { network: network(context.req.query('network')), limit: intParam(context.req.query('limit'), 20) }),
  )
})

// A kept profile, its figures over time and its latest kept posts.
contentRoutes.get('/profiles/:network/:username', async (context) => {
  const db = currentDatabase()
  if (!db) return unavailable(context)
  const found = await profileHistory(db, context.req.param('network'), context.req.param('username').replace(/^@/, ''))
  return found ? context.json(found) : context.json({ error: 'Not kept' }, 404)
})

// Hashtags used most (&network=, &since=YYYY-MM-DD).
contentRoutes.get('/hashtags', async (context) => {
  const db = currentDatabase()
  if (!db) return unavailable(context)
  return context.json(
    await topHashtags(db, {
      network: network(context.req.query('network')),
      since: dateParam(context.req.query('since')),
      limit: intParam(context.req.query('limit'), 30),
    }),
  )
})

contentRoutes.get('/stats', async (context) => {
  const db = currentDatabase()
  if (!db) return unavailable(context)
  return context.json({ ...(await contentStats(db)), retention_days: RETENTION_DAYS })
})

// Once a day (and a minute after starting), what has gone stale goes.
export const startRetention = () => {
  const prune = async () => {
    const db = currentDatabase()
    if (!db) return
    const { posts } = await pruneContent(db, RETENTION_DAYS).catch((error: unknown) => {
      log.error('Could not prune content', { error })
      return { posts: 0 }
    })
    if (posts) log.info('Pruned content', { posts, retention_days: RETENTION_DAYS })
  }
  setTimeout(() => void prune(), 60_000)
  setInterval(() => void prune(), DAY_MS)
}
