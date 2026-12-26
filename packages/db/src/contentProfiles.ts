// Searching the kept profiles, and one profile's figures over time.

import { sql } from 'drizzle-orm'
import type { ProfileHistory, ProfileSearch, StoredProfile } from './apiTypes'
import { rowsAs, type Database } from './client'
import { num } from './contentValues'
import { searchPosts } from './contentSearch'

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
  const [profile] = rowsAs<ProfileRow & { id: number }>(rows)
  if (!profile) return null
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
