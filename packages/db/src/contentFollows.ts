// «Para ti» from the kept content: the posts of what a user follows, and what is new.

import { sql } from 'drizzle-orm'
import { rowsAs, type Database } from './client'
import { toPost, type PostRow } from './contentSearch'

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
  return { posts: rowsAs<PostRow & { items: string[] }>(rows).map((row) => ({ ...toPost(row), items: row.items })) }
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
  const items = rowsAs<{ item: string; seen_at: Date; posts: number }>(rows).map((row) => {
    const [network, kind, ...key] = String(row.item).split(':')
    return { network, kind, key: key.join(':'), posts: Number(row.posts), seen_at: new Date(row.seen_at).toISOString() }
  })
  return { total: items.reduce((sum, item) => sum + item.posts, 0), items }
}
