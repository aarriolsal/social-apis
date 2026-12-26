// Searching the kept posts: filters, figures over time, hashtags and what is kept in all.

import { sql, type SQL } from 'drizzle-orm'
import type { ContentSearch, PostStats, StoredPost, TopHashtags } from './apiTypes'
import { rowsAs, type Database } from './client'
import { date, num } from './contentValues'
import { normalizeTag } from './contentText'

export type PostSearch = {
  // Words, "exact phrase", a or b, -without (as in web search engines); #tag for a hashtag.
  query?: string
  network?: string | null
  author?: string | null
  // One or more hashtags: posts with any of them, or with all ('all').
  hashtag?: string | string[] | null
  hashtagMode?: 'any' | 'all'
  // Where they were kept from besides their author: trend, search, tag, place, community.
  origin?: string | null
  from?: string | null
  // Seen (passed through the app) since this day: e.g. with origin «trend», trending then.
  seenFrom?: string | null
  to?: string | null
  withMedia?: boolean
  // Only those found deleted.
  deleted?: boolean
  // popular: most viewed first (then most liked), for «what was trending in these days».
  sort?: 'relevance' | 'date' | 'popular'
  limit?: number
  offset?: number
}

export type PostRow = {
  id: number
  network: string
  external_id: string
  author_username: string | null
  author_name: string | null
  author_avatar: string | null
  author_verified: boolean | null
  text: string
  created_at: Date | null
  url: string | null
  path: string
  media: { type: string; url: string | null; thumbnail_url: string | null; width?: number; height?: number }[]
  likes: number | null
  replies: number | null
  reposts: number | null
  views: number | null
  first_seen: Date
  last_seen: Date
  deleted_at: Date | null
  rank: number | null
}

export const toPost = (row: PostRow): StoredPost => ({
  network: row.network,
  id: row.external_id,
  author: row.author_username
    ? { username: row.author_username, name: row.author_name, avatar_url: row.author_avatar, verified: Boolean(row.author_verified) }
    : null,
  text: row.text,
  created_at: row.created_at?.toISOString() ?? null,
  url: row.url,
  path: row.path,
  media: row.media,
  likes: num(row.likes),
  replies: num(row.replies),
  reposts: num(row.reposts),
  views: num(row.views),
  first_seen: row.first_seen.toISOString(),
  last_seen: row.last_seen.toISOString(),
  deleted_at: row.deleted_at?.toISOString() ?? null,
})

export const and = (conditions: (SQL | null)[]) => {
  const present = conditions.filter((condition): condition is SQL => condition !== null)
  return present.length ? sql`WHERE ${sql.join(present, sql` AND `)}` : sql``
}

// The hashtags a search asks for: given apart, or a lone #tag as the whole query.
const searchTags = (search: PostSearch, tagOnly: string | null) => {
  const given = (Array.isArray(search.hashtag) ? search.hashtag : search.hashtag ? [search.hashtag] : []).map(normalizeTag)
  return [...new Set([...given, ...(tagOnly ? [tagOnly] : [])].filter((tag) => tag.length > 0 && tag.length <= 100))].slice(0, 20)
}

// Posts with any of the hashtags, or with all of them.
const tagsCondition = (tags: string[], mode: PostSearch['hashtagMode']) => {
  if (!tags.length) return null
  const hasTags = sql`SELECT 1 FROM post_hashtags ph JOIN hashtags h ON h.id = ph.hashtag_id
    WHERE ph.post_id = p.id AND h.tag IN (${sql.join(
      tags.map((tag) => sql`${tag}`),
      sql`, `,
    )})`
  return mode === 'all' && tags.length > 1 ? sql`(SELECT count(*) FROM (${hasTags}) AS found) = ${tags.length}` : sql`EXISTS (${hasTags})`
}

const periodConditions = (search: PostSearch) => [
  search.from ? sql`p.created_at >= ${date(search.from)}` : null,
  search.seenFrom ? sql`p.last_seen >= ${date(search.seenFrom)}` : null,
  search.to ? sql`p.created_at < ${date(search.to)}::timestamptz + interval '1 day'` : null,
]

// The WHERE of a search of kept posts (on `posts p`), its full-text query and its hashtags.
export const postFilter = (search: PostSearch) => {
  const raw = search.query?.trim() ?? ''
  // A lone #tag is a hashtag search (exact), not words.
  const tagOnly = /^#[\p{L}][\p{L}\p{N}_]*$/u.test(raw) ? normalizeTag(raw) : null
  const tags = searchTags(search, tagOnly)
  const words = tagOnly ? '' : raw
  const query = words ? sql`websearch_to_tsquery('simple', f_unaccent(${words}))` : null
  const conditions = [
    query ? sql`p.search @@ ${query}` : null,
    search.network ? sql`p.network = ${search.network}` : null,
    search.author ? sql`lower(p.author_username) = lower(${search.author})` : null,
    tagsCondition(tags, search.hashtagMode),
    search.origin ? sql`EXISTS (SELECT 1 FROM post_sources ps WHERE ps.post_id = p.id AND ps.kind = ${search.origin})` : null,
    ...periodConditions(search),
    search.withMedia ? sql`jsonb_array_length(p.media) > 0` : null,
    search.deleted ? sql`p.deleted_at IS NOT NULL` : null,
  ]
  return { raw, tags, query, conditions, where: and(conditions) }
}

// Posts kept, newest or most relevant first, and how many match in all.
export const searchPosts = async (db: Database, search: PostSearch): Promise<ContentSearch> => {
  const { raw, tags, query, where } = postFilter(search)
  const limit = Math.min(Math.max(search.limit ?? 20, 1), 100)
  const offset = Math.max(search.offset ?? 0, 0)

  const rank = query ? sql`ts_rank_cd(p.search, ${query})` : sql`NULL::real`
  const order =
    search.sort === 'relevance' && query
      ? sql`ORDER BY rank DESC, p.created_at DESC NULLS LAST`
      : search.sort === 'popular'
        ? sql`ORDER BY p.views DESC NULLS LAST, p.likes DESC NULLS LAST, p.id DESC`
        : sql`ORDER BY p.created_at DESC NULLS LAST, p.id DESC`

  const [rows, total] = await Promise.all([
    db.execute<PostRow>(sql`
      SELECT p.*, pr.avatar_url AS author_avatar, pr.verified AS author_verified, ${rank} AS rank
      FROM posts p LEFT JOIN profiles pr ON pr.id = p.profile_id
      ${where} ${order} LIMIT ${limit} OFFSET ${offset}`),
    db.execute<{ total: number }>(sql`SELECT count(*)::int AS total FROM posts p ${where}`),
  ])
  return { query: raw, hashtag: tags[0] ?? null, hashtags: tags, total: total[0].total, offset, posts: rowsAs<PostRow>(rows).map(toPost) }
}

// What the kept posts of a search add up to (a topic of the collection page): how many,
// how many published each of the last `days` days, by network and the authors with most.
export const postStats = async (db: Database, search: PostSearch, days = 14): Promise<PostStats> => {
  const { raw, conditions, where } = postFilter(search)
  const since = sql`(current_date - ${days - 1}::int)`
  const [totals, byDay, byNetwork, authors] = await Promise.all([
    db.execute<{ total: number; today: number; week: number }>(sql`
      SELECT count(*)::int AS total,
        count(*) FILTER (WHERE p.created_at >= current_date)::int AS today,
        count(*) FILTER (WHERE p.created_at >= current_date - 6)::int AS week
      FROM posts p ${where}`),
    db.execute<{ day: string; posts: number }>(sql`
      SELECT to_char(d.day, 'YYYY-MM-DD') AS day, count(p.id)::int AS posts
      FROM generate_series(${since}, current_date, interval '1 day') AS d(day)
      LEFT JOIN (SELECT p.id, p.created_at FROM posts p ${where}) p ON p.created_at >= d.day AND p.created_at < d.day + interval '1 day'
      GROUP BY d.day ORDER BY d.day`),
    db.execute<{ network: string; posts: number }>(sql`
      SELECT p.network, count(*)::int AS posts FROM posts p ${where} GROUP BY p.network ORDER BY posts DESC`),
    db.execute<{ network: string; username: string; name: string | null; avatar_url: string | null; posts: number }>(sql`
      SELECT p.network, p.author_username AS username, max(p.author_name) AS name, max(pr.avatar_url) AS avatar_url, count(*)::int AS posts
      FROM posts p LEFT JOIN profiles pr ON pr.id = p.profile_id
      ${and([...conditions, sql`p.author_username IS NOT NULL`])}
      GROUP BY p.network, p.author_username ORDER BY posts DESC, username LIMIT 10`),
  ])
  return {
    query: raw,
    total: totals[0].total,
    today: totals[0].today,
    week: totals[0].week,
    days: [...byDay].map((row) => ({ day: String(row.day), posts: Number(row.posts) })),
    networks: [...byNetwork].map((row) => ({ network: String(row.network), posts: Number(row.posts) })),
    authors: rowsAs<PostStats['authors'][number]>(authors).map((row) => ({ ...row, posts: Number(row.posts) })),
  }
}

// Hashtags used most in the kept posts (of a network, since a date).
export const topHashtags = async (
  db: Database,
  { network, since, limit = 30 }: { network?: string | null; since?: string | null; limit?: number } = {},
): Promise<TopHashtags> => {
  const rows = await db.execute<{ tag: string; posts: number; networks: string[] }>(sql`
    SELECT h.tag, count(*)::int AS posts, array_agg(DISTINCT p.network) AS networks
    FROM post_hashtags ph JOIN hashtags h ON h.id = ph.hashtag_id JOIN posts p ON p.id = ph.post_id
    ${and([network ? sql`p.network = ${network}` : null, since ? sql`p.created_at >= ${date(since)}` : null])}
    GROUP BY h.tag ORDER BY posts DESC, h.tag LIMIT ${Math.min(Math.max(limit, 1), 100)}`)
  return { hashtags: rowsAs<TopHashtags['hashtags'][number]>(rows) }
}

// What is kept, in figures.
export const contentStats = async (db: Database) => {
  const [byNetwork, totals] = await Promise.all([
    db.execute<{ network: string; posts: number; profiles: number }>(sql`
      SELECT n.network,
             (SELECT count(*)::int FROM posts WHERE network = n.network) AS posts,
             (SELECT count(*)::int FROM profiles WHERE network = n.network) AS profiles
      FROM (SELECT DISTINCT network FROM profiles UNION SELECT DISTINCT network FROM posts) n ORDER BY n.network`),
    db.execute<{ posts: number; profiles: number; hashtags: number; snapshots: number; oldest: Date | null }>(sql`
      SELECT (SELECT count(*)::int FROM posts) AS posts, (SELECT count(*)::int FROM profiles) AS profiles,
             (SELECT count(*)::int FROM hashtags) AS hashtags, (SELECT count(*)::int FROM metric_snapshots) AS snapshots,
             (SELECT min(first_seen) FROM posts) AS oldest`),
  ])
  const [total] = rowsAs<{ posts: number; profiles: number; hashtags: number; snapshots: number; oldest: Date | null }>(totals)
  return {
    posts: total.posts,
    profiles: total.profiles,
    hashtags: total.hashtags,
    snapshots: total.snapshots,
    oldest: total.oldest?.toISOString() ?? null,
    networks: rowsAs<{ network: string; posts: number; profiles: number }>(byNetwork),
  }
}
