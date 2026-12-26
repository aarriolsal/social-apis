// The content that passed through the APIs (profiles, posts, their hashtags, mentions and
// links, and their figures over time), shared by every user, and the search over it.

import { sql, type SQL } from 'drizzle-orm'
import type { ContentSource, PostRecord, ProfileRecord } from '@social-apis/core/server'
import type { ContentSearch, PostStats, ProfileHistory, ProfileSearch, StoredPost, StoredProfile, TopHashtags } from './api-types'
import { rowsAs, type Database } from './client'

// The common shapes every network's answers are turned into.
export type { ContentSource, PostRecord, ProfileRecord } from '@social-apis/core/server'

const MAX_TEXT = 20_000
// Figures are noted at most this often per profile or post.
const SNAPSHOT_EVERY = '1 hour'

// bigint columns come back as strings from raw queries; figures fit in a number.
const num = (value: unknown) => (value == null ? null : Number(value))

const count = (value: number | null | undefined) => (typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : null)
const date = (value: string | null | undefined) => {
  const parsed = value ? new Date(value) : null
  return parsed && !Number.isNaN(parsed.getTime()) ? parsed.toISOString() : null
}

// ---------------------------------------------------------------- text extraction

// #tags: a letter, then letters, digits or underscores (any alphabet).
// Not after a letter, digit, &, / or = (inside a word, an entity or a link).
const HASHTAG = /(?:^|[^\p{L}\p{N}_&/=])#([\p{L}][\p{L}\p{N}_]{0,99})/gu
const MENTION = /(?:^|[^\p{L}\p{N}_.@])@([A-Za-z0-9_](?:[A-Za-z0-9_.]{0,38}[A-Za-z0-9_])?)/gu
const LINK = /https?:\/\/[^\s<>"'«»]+/g

// A hashtag as it's kept: lower case, without accents (so #Otán and #otan are one).
export const normalizeTag = (tag: string) => tag.replace(/^#/, '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export const extractHashtags = (text: string) => [...new Set([...text.matchAll(HASHTAG)].map((match) => normalizeTag(match[1])))]
export const extractMentions = (text: string) => [...new Set([...text.matchAll(MENTION)].map((match) => match[1]))]
export const extractLinks = (text: string) =>
  [
    ...new Set(
      [...text.matchAll(LINK)]
        .map((match) => match[0].replace(/[).,;:!?»]+$/, ''))
        .filter((url) => url.length <= 2000)
        .flatMap((url) => {
          try {
            return [{ url, domain: new URL(url).hostname.replace(/^www\./, '').toLowerCase() }]
          } catch {
            return []
          }
        })
        .map((link) => JSON.stringify(link)),
    ),
  ].map((link) => JSON.parse(link) as { url: string; domain: string })

// ---------------------------------------------------------------- storing

const upsertProfile = async (db: Database, profile: ProfileRecord) => {
  const rows = await db.execute<{ id: number }>(sql`
    INSERT INTO profiles (network, username, external_id, name, bio, avatar_url, url, verified, followers, following, posts_count)
    VALUES (${profile.network}, ${profile.username}, ${profile.externalId ?? null}, ${profile.name ?? null}, ${profile.bio ?? null},
            ${profile.avatarUrl ?? null}, ${profile.url ?? null}, ${profile.verified ?? null}, ${count(profile.followers)},
            ${count(profile.following)}, ${count(profile.postsCount)})
    ON CONFLICT (network, lower(username)) DO UPDATE SET
      username = excluded.username,
      external_id = coalesce(excluded.external_id, profiles.external_id),
      name = coalesce(excluded.name, profiles.name),
      bio = coalesce(excluded.bio, profiles.bio),
      avatar_url = coalesce(excluded.avatar_url, profiles.avatar_url),
      url = coalesce(excluded.url, profiles.url),
      verified = coalesce(excluded.verified, profiles.verified),
      followers = coalesce(excluded.followers, profiles.followers),
      following = coalesce(excluded.following, profiles.following),
      posts_count = coalesce(excluded.posts_count, profiles.posts_count),
      last_seen = now()
    RETURNING id`)
  const id = rows[0].id
  if (profile.followers != null || profile.postsCount != null) {
    await db.execute(sql`
      INSERT INTO metric_snapshots (profile_id, followers, following, posts_count)
      SELECT ${id}, ${count(profile.followers)}, ${count(profile.following)}, ${count(profile.postsCount)}
      WHERE NOT EXISTS (SELECT 1 FROM metric_snapshots WHERE profile_id = ${id} AND at > now() - ${SNAPSHOT_EVERY}::interval)`)
  }
  return id
}

// The author's row, created with what the post says about them when it's new.
const authorId = async (db: Database, post: PostRecord) => {
  if (!post.author?.username) return null
  const rows = await db.execute<{ id: number }>(sql`
    INSERT INTO profiles (network, username, name, avatar_url, verified)
    VALUES (${post.network}, ${post.author.username}, ${post.author.name ?? null}, ${post.author.avatarUrl ?? null}, ${post.author.verified ?? null})
    ON CONFLICT (network, lower(username)) DO UPDATE SET
      name = coalesce(profiles.name, excluded.name),
      avatar_url = coalesce(excluded.avatar_url, profiles.avatar_url),
      last_seen = now()
    RETURNING id`)
  return rows[0].id
}

const upsertPost = async (db: Database, post: PostRecord, source?: ContentSource) => {
  const text = post.text.slice(0, MAX_TEXT)
  const media = JSON.stringify(
    (post.media ?? []).map((item) => ({
      type: item.type,
      url: item.url,
      thumbnail_url: item.thumbnailUrl ?? null,
      ...(item.width && item.height ? { width: item.width, height: item.height } : {}),
    })),
  )
  const profileId = await authorId(db, post)
  const rows = await db.execute<{ id: number }>(sql`
    INSERT INTO posts (network, external_id, profile_id, author_username, author_name, text, created_at, url, path, media, likes, replies, reposts, views)
    VALUES (${post.network}, ${post.externalId}, ${profileId}, ${post.author?.username ?? null}, ${post.author?.name ?? null}, ${text},
            ${date(post.createdAt)}, ${post.url ?? null}, ${post.path}, ${media}::text::jsonb, ${count(post.likes)}, ${count(post.replies)},
            ${count(post.reposts)}, ${count(post.views)})
    ON CONFLICT (network, external_id) DO UPDATE SET
      profile_id = coalesce(excluded.profile_id, posts.profile_id),
      author_username = coalesce(excluded.author_username, posts.author_username),
      author_name = coalesce(excluded.author_name, posts.author_name),
      -- Some lists only bring a part of the text: keep the longest seen.
      text = CASE WHEN length(excluded.text) >= length(posts.text) THEN excluded.text ELSE posts.text END,
      created_at = coalesce(excluded.created_at, posts.created_at),
      url = coalesce(excluded.url, posts.url),
      media = CASE WHEN jsonb_array_length(excluded.media) > 0 THEN excluded.media ELSE posts.media END,
      likes = coalesce(excluded.likes, posts.likes),
      replies = coalesce(excluded.replies, posts.replies),
      reposts = coalesce(excluded.reposts, posts.reposts),
      views = coalesce(excluded.views, posts.views),
      last_seen = now(),
      -- Seen again: it wasn't deleted after all.
      missing_at = NULL,
      deleted_at = NULL
    RETURNING id, text`)
  const { id } = rows[0]
  const kept = (rows[0] as unknown as { text: string }).text

  // What the text contains, from scratch (it may have grown or been edited).
  await db.execute(sql`DELETE FROM post_hashtags WHERE post_id = ${id}`)
  const tags = new Set([
    ...extractHashtags(kept),
    ...(post.hashtags ?? []).map(normalizeTag).filter((tag) => tag.length > 0 && tag.length <= 100),
  ])
  for (const tag of tags) {
    await db.execute(sql`
      WITH tag AS (
        INSERT INTO hashtags (tag) VALUES (${tag}) ON CONFLICT (tag) DO UPDATE SET tag = excluded.tag RETURNING id
      )
      INSERT INTO post_hashtags (post_id, hashtag_id) SELECT ${id}, id FROM tag ON CONFLICT DO NOTHING`)
  }
  await db.execute(sql`DELETE FROM post_mentions WHERE post_id = ${id}`)
  for (const username of new Set([...extractMentions(kept), ...(post.mentions ?? []).filter((name) => /^[\w.]{1,40}$/.test(name))]))
    await db.execute(sql`INSERT INTO post_mentions (post_id, username) VALUES (${id}, ${username}) ON CONFLICT DO NOTHING`)
  await db.execute(sql`DELETE FROM post_links WHERE post_id = ${id}`)
  for (const link of extractLinks([kept, ...(post.links ?? [])].join(' ')))
    await db.execute(sql`INSERT INTO post_links (post_id, url, domain) VALUES (${id}, ${link.url}, ${link.domain}) ON CONFLICT DO NOTHING`)

  if (source?.kind && source.key) {
    await db.execute(sql`
      INSERT INTO post_sources (post_id, network, kind, key) VALUES (${id}, ${post.network}, ${source.kind}, ${source.key}) ON CONFLICT DO NOTHING`)
  }

  if ([post.likes, post.replies, post.reposts, post.views].some((value) => value != null)) {
    await db.execute(sql`
      INSERT INTO metric_snapshots (post_id, likes, replies, reposts, views)
      SELECT ${id}, ${count(post.likes)}, ${count(post.replies)}, ${count(post.reposts)}, ${count(post.views)}
      WHERE NOT EXISTS (SELECT 1 FROM metric_snapshots WHERE post_id = ${id} AND at > now() - ${SNAPSHOT_EVERY}::interval)`)
  }
}

// Keeps what an answer contained. Each item in its own transaction: a bad one doesn't
// lose the rest.
export const storeContent = async (
  db: Database,
  { profiles = [], posts = [], source }: { profiles?: ProfileRecord[]; posts?: PostRecord[]; source?: ContentSource },
) => {
  for (const profile of profiles) if (profile.username) await db.transaction((tx) => upsertProfile(tx as unknown as Database, profile))
  for (const post of posts)
    if (post.externalId && post.path) await db.transaction((tx) => upsertPost(tx as unknown as Database, post, source))
}

// ---------------------------------------------------------------- «Para ti»

// The posts of what a user follows, each with the followed item it comes from
// ("network:kind:key") and when the user last saw that item: by its author (a profile), by
// where it was found (a place, a community…) or by its hashtag.
const followMatches = (userId: string) => sql`
  SELECT p.id AS post_id, f.network || ':' || f.kind || ':' || f.key AS item, f.seen_at
  FROM follows f JOIN posts p ON p.network = f.network AND f.kind = 'profile' AND lower(p.author_username) = lower(f.key)
  WHERE f.user_id = ${userId}
  UNION
  SELECT ps.post_id, f.network || ':' || f.kind || ':' || f.key, f.seen_at
  FROM follows f JOIN post_sources ps ON ps.network = f.network AND ps.kind = f.kind AND lower(ps.key) = lower(f.key)
  WHERE f.user_id = ${userId}
  UNION
  SELECT ph.post_id, f.network || ':' || f.kind || ':' || f.key, f.seen_at
  FROM follows f
    JOIN hashtags h ON f.kind = 'tag' AND h.tag = lower(f_unaccent(replace(f.key, '-', '')))
    JOIN post_hashtags ph ON ph.hashtag_id = h.id
    JOIN posts p2 ON p2.id = ph.post_id AND p2.network = f.network
  WHERE f.user_id = ${userId}`

// «Para ti» from what was kept: the latest posts of what the user follows.
export const followedPosts = async (db: Database, userId: string, { limit = 200 }: { limit?: number } = {}) => {
  const rows = await db.execute<PostRow & { items: string[] }>(sql`
    WITH matches AS (${followMatches(userId)})
    SELECT p.*, pr.avatar_url AS author_avatar, pr.verified AS author_verified, NULL::real AS rank, array_agg(DISTINCT m.item) AS items
    FROM matches m JOIN posts p ON p.id = m.post_id LEFT JOIN profiles pr ON pr.id = p.profile_id
    GROUP BY p.id, pr.avatar_url, pr.verified
    ORDER BY p.created_at DESC NULLS LAST, p.id DESC
    LIMIT ${Math.min(Math.max(limit, 1), 500)}`)
  return { posts: [...rows].map((row) => ({ ...toPost(row as PostRow), items: (row as { items: string[] }).items })) }
}

// What each followed item published since the user last saw it (published after that and
// kept): how many, and when that was. Items with nothing new are left out.
export const unreadFollows = async (db: Database, userId: string) => {
  const rows = await db.execute<{ item: string; seen_at: Date; posts: number }>(sql`
    WITH matches AS (${followMatches(userId)})
    SELECT m.item, m.seen_at, count(DISTINCT p.id)::int AS posts
    FROM matches m JOIN posts p ON p.id = m.post_id
    WHERE p.created_at > m.seen_at
    GROUP BY m.item, m.seen_at`)
  const items = [...rows].map((row) => {
    const [network, kind, ...key] = String(row.item).split(':')
    return { network, kind, key: key.join(':'), posts: Number(row.posts), seen_at: new Date(row.seen_at as Date).toISOString() }
  })
  return { total: items.reduce((sum, item) => sum + item.posts, 0), items }
}

// ---------------------------------------------------------------- searching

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

type PostRow = {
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

const toPost = (row: PostRow): StoredPost => ({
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

const and = (conditions: (SQL | null)[]) => {
  const present = conditions.filter((condition): condition is SQL => condition !== null)
  return present.length ? sql`WHERE ${sql.join(present, sql` AND `)}` : sql``
}

// The WHERE of a search of kept posts (on `posts p`), its full-text query and its hashtags.
export const postFilter = (search: PostSearch) => {
  const raw = search.query?.trim() ?? ''
  // A lone #tag is a hashtag search (exact), not words.
  const tagOnly = /^#[\p{L}][\p{L}\p{N}_]*$/u.test(raw) ? normalizeTag(raw) : null
  const given = (Array.isArray(search.hashtag) ? search.hashtag : search.hashtag ? [search.hashtag] : []).map(normalizeTag)
  const tags = [...new Set([...given, ...(tagOnly ? [tagOnly] : [])].filter((tag) => tag.length > 0 && tag.length <= 100))].slice(0, 20)
  const hasTags = sql`SELECT 1 FROM post_hashtags ph JOIN hashtags h ON h.id = ph.hashtag_id
    WHERE ph.post_id = p.id AND h.tag IN (${sql.join(
      tags.map((tag) => sql`${tag}`),
      sql`, `,
    )})`
  const words = tagOnly ? '' : raw
  const query = words ? sql`websearch_to_tsquery('simple', f_unaccent(${words}))` : null
  const conditions = [
    query ? sql`p.search @@ ${query}` : null,
    search.network ? sql`p.network = ${search.network}` : null,
    search.author ? sql`lower(p.author_username) = lower(${search.author})` : null,
    !tags.length
      ? null
      : search.hashtagMode === 'all' && tags.length > 1
        ? sql`(SELECT count(*) FROM (${hasTags}) AS found) = ${tags.length}`
        : sql`EXISTS (${hasTags})`,
    search.origin ? sql`EXISTS (SELECT 1 FROM post_sources ps WHERE ps.post_id = p.id AND ps.kind = ${search.origin})` : null,
    search.from ? sql`p.created_at >= ${date(search.from)}` : null,
    search.seenFrom ? sql`p.last_seen >= ${date(search.seenFrom)}` : null,
    search.to ? sql`p.created_at < ${date(search.to)}::timestamptz + interval '1 day'` : null,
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
    authors: [...authors].map((row) => ({
      network: String(row.network),
      username: String(row.username),
      name: (row.name as string | null) ?? null,
      avatar_url: (row.avatar_url as string | null) ?? null,
      posts: Number(row.posts),
    })),
  }
}

type ProfileRow = {
  network: string
  username: string
  name: string | null
  bio: string | null
  avatar_url: string | null
  url: string | null
  verified: boolean | null
  followers: number | null
  following: number | null
  posts_count: number | null
  posts_kept: number
  first_seen: Date
  last_seen: Date
}

const toProfile = (row: ProfileRow): StoredProfile => ({
  network: row.network,
  username: row.username,
  name: row.name,
  bio: row.bio,
  avatar_url: row.avatar_url,
  url: row.url,
  verified: Boolean(row.verified),
  followers: num(row.followers),
  following: num(row.following),
  posts_count: num(row.posts_count),
  posts_kept: row.posts_kept,
  first_seen: row.first_seen.toISOString(),
  last_seen: row.last_seen.toISOString(),
})

// Profiles kept whose @name or name look like `query` (typos and accents allowed).
export const searchProfiles = async (
  db: Database,
  query: string,
  { network, limit = 20 }: { network?: string | null; limit?: number } = {},
): Promise<ProfileSearch> => {
  const term = query.trim().replace(/^@/, '')
  if (!term) return { query, profiles: [] as StoredProfile[] }
  const rows = await db.execute<ProfileRow>(sql`
    SELECT pr.*, (SELECT count(*)::int FROM posts WHERE profile_id = pr.id) AS posts_kept
    FROM profiles pr
    WHERE (f_unaccent(lower(pr.username || ' ' || coalesce(pr.name, ''))) % f_unaccent(lower(${term}))
        OR f_unaccent(lower(pr.username || ' ' || coalesce(pr.name, ''))) LIKE '%' || f_unaccent(lower(${term})) || '%')
      ${network ? sql`AND pr.network = ${network}` : sql``}
    ORDER BY similarity(f_unaccent(lower(pr.username || ' ' || coalesce(pr.name, ''))), f_unaccent(lower(${term}))) DESC, pr.followers DESC NULLS LAST
    LIMIT ${Math.min(Math.max(limit, 1), 100)}`)
  return { query, profiles: rowsAs<ProfileRow>(rows).map(toProfile) }
}

// One kept profile, its figures over time and its latest kept posts.
export const profileHistory = async (db: Database, network: string, username: string): Promise<ProfileHistory | null> => {
  const rows = await db.execute<ProfileRow & { id: number }>(sql`
    SELECT pr.*, (SELECT count(*)::int FROM posts WHERE profile_id = pr.id) AS posts_kept
    FROM profiles pr WHERE pr.network = ${network} AND lower(pr.username) = lower(${username})`)
  if (!rows.length) return null
  const profile = rows[0] as ProfileRow & { id: number }
  const [snapshots, latest] = await Promise.all([
    db.execute<{ at: Date; followers: number | null; following: number | null; posts_count: number | null }>(sql`
      SELECT at, followers, following, posts_count FROM metric_snapshots WHERE profile_id = ${profile.id} ORDER BY at`),
    searchPosts(db, { network, author: profile.username, limit: 20 }),
  ])
  return {
    profile: toProfile(profile),
    snapshots: [...snapshots].map((row) => ({
      at: row.at.toISOString(),
      followers: num(row.followers),
      following: num(row.following),
      posts_count: num(row.posts_count),
    })),
    posts: latest.posts,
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
  return { hashtags: [...rows] as TopHashtags['hashtags'] }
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
  const total = totals[0] as { posts: number; profiles: number; hashtags: number; snapshots: number; oldest: Date | null }
  return {
    posts: total.posts,
    profiles: total.profiles,
    hashtags: total.hashtags,
    snapshots: total.snapshots,
    oldest: total.oldest?.toISOString() ?? null,
    networks: [...byNetwork] as { network: string; posts: number; profiles: number }[],
  }
}

// ---------------------------------------------------------------- retention

// Removes posts not seen for `days`, except those of followed profiles, and old figures;
// then hashtags no post uses and profiles with nothing left not seen for that long.
export const pruneContent = async (db: Database, days: number) => {
  const cutoff = sql`now() - ${`${days} days`}::interval`
  const removed = await db.execute<{ id: number }>(sql`
    DELETE FROM posts p WHERE p.last_seen < ${cutoff}
      AND NOT EXISTS (SELECT 1 FROM follows f WHERE f.network = p.network AND f.kind = 'profile' AND lower(f.key) = lower(p.author_username))
    RETURNING p.id`)
  await db.execute(sql`DELETE FROM metric_snapshots WHERE at < ${cutoff}`)
  await db.execute(sql`DELETE FROM hashtags h WHERE NOT EXISTS (SELECT 1 FROM post_hashtags ph WHERE ph.hashtag_id = h.id)`)
  await db.execute(sql`
    DELETE FROM profiles pr WHERE pr.last_seen < ${cutoff}
      AND NOT EXISTS (SELECT 1 FROM posts WHERE profile_id = pr.id)
      AND NOT EXISTS (SELECT 1 FROM follows f WHERE f.network = pr.network AND f.kind = 'profile' AND lower(f.key) = lower(pr.username))`)
  return { posts: removed.length }
}
