// The «Estadísticas» page: what was kept, where it came from, when it is published, how the
// followed profiles grow and how the background jobs go, over a period (and a network).

import { sql, type SQL } from 'drizzle-orm'
import { rowsAs, type Database } from './client'
import type { Stats } from './apiTypes'
import { postFilter } from './contentSearch'

export type StatsQuery = {
  // The last `days` days, today included.
  days: number
  network?: string | null
  // The viewer's time zone (IANA name): days and hours are theirs.
  timeZone: string
}

const int = (value: unknown) => Number(value ?? 0)

// The period asked for, in the user's time zone, and the network it's narrowed to (if any).
const scopeOf = ({ days, network, timeZone }: StatsQuery) => ({
  days,
  network,
  timeZone,
  since: sql`(date_trunc('day', now() AT TIME ZONE ${timeZone}) - make_interval(days => ${days - 1})) AT TIME ZONE ${timeZone}`,
  day: (column: SQL) => sql`to_char(${column} AT TIME ZONE ${timeZone}, 'YYYY-MM-DD')`,
  onNetwork: (column: SQL) => (network ? sql`AND ${column} = ${network}` : sql``),
})
type Scope = ReturnType<typeof scopeOf>

// What the archive gathered in the period: days, totals, by day, origin, hashtag, hour and network.
const contentQueries = (db: Database, { days, timeZone, since, day, onNetwork }: Scope) =>
  Promise.all([
    db.execute<{ day: string }>(sql`
      SELECT to_char(d, 'YYYY-MM-DD') AS day
      FROM generate_series(date_trunc('day', now() AT TIME ZONE ${timeZone}) - make_interval(days => ${days - 1}),
        date_trunc('day', now() AT TIME ZONE ${timeZone}), interval '1 day') AS d`),
    db.execute(sql`
      SELECT
        (SELECT count(*) FROM posts p WHERE true ${onNetwork(sql`p.network`)}) AS posts,
        (SELECT count(*) FROM posts p WHERE p.first_seen >= ${since} ${onNetwork(sql`p.network`)}) AS new_posts,
        (SELECT count(*) FROM profiles pr WHERE true ${onNetwork(sql`pr.network`)}) AS profiles,
        (SELECT count(DISTINCT ph.hashtag_id) FROM post_hashtags ph JOIN posts p ON p.id = ph.post_id
          WHERE p.first_seen >= ${since} ${onNetwork(sql`p.network`)}) AS hashtags,
        (SELECT count(*) FROM posts p WHERE p.deleted_at >= ${since} ${onNetwork(sql`p.network`)}) AS deleted`),
    db.execute(sql`
      SELECT ${day(sql`p.first_seen`)} AS day, p.network, count(*) AS posts
      FROM posts p WHERE p.first_seen >= ${since} ${onNetwork(sql`p.network`)} GROUP BY 1, 2`),
    db.execute(sql`
      SELECT ps.kind, count(DISTINCT p.id) AS posts
      FROM post_sources ps JOIN posts p ON p.id = ps.post_id
      WHERE p.first_seen >= ${since} ${onNetwork(sql`p.network`)} GROUP BY ps.kind ORDER BY posts DESC`),
    db.execute(sql`
      SELECT h.tag, count(*) AS posts
      FROM post_hashtags ph JOIN hashtags h ON h.id = ph.hashtag_id JOIN posts p ON p.id = ph.post_id
      WHERE p.created_at >= ${since} ${onNetwork(sql`p.network`)} GROUP BY h.tag ORDER BY posts DESC, h.tag LIMIT 12`),
    db.execute(sql`
      SELECT extract(isodow FROM p.created_at AT TIME ZONE ${timeZone}) AS dow,
        extract(hour FROM p.created_at AT TIME ZONE ${timeZone}) AS hour, count(*) AS posts
      FROM posts p WHERE p.created_at >= ${since} ${onNetwork(sql`p.network`)} GROUP BY 1, 2`),
    db.execute(sql`
      SELECT p.network, count(*) AS posts, round(avg(p.likes)) AS likes, round(avg(p.views)) AS views
      FROM posts p WHERE p.created_at >= ${since} ${onNetwork(sql`p.network`)} GROUP BY p.network ORDER BY p.network`),
  ])

// What the user follows grew, the posts that gained most views, and how the collection went.
const growthQueries = (db: Database, userId: string, { since, day, onNetwork }: Scope) =>
  Promise.all([
    db.execute(sql`
      SELECT pr.network, pr.username, pr.name, pr.avatar_url,
        coalesce(json_agg(json_build_object('day', s.day, 'followers', s.followers) ORDER BY s.day)
          FILTER (WHERE s.day IS NOT NULL), '[]') AS points
      FROM follows f
        JOIN profiles pr ON pr.network = f.network AND lower(pr.username) = lower(f.key)
        LEFT JOIN LATERAL (
          SELECT DISTINCT ON (snapshot.day) snapshot.day, snapshot.followers
          FROM (
            SELECT ${day(sql`m.at`)} AS day, m.at, m.followers FROM metric_snapshots m
            WHERE m.profile_id = pr.id AND m.at >= ${since} AND m.followers IS NOT NULL
          ) snapshot
          ORDER BY snapshot.day, snapshot.at DESC
        ) s ON true
      WHERE f.user_id = ${userId} AND f.kind = 'profile' ${onNetwork(sql`f.network`)}
      GROUP BY pr.id ORDER BY pr.network, lower(pr.username)`),
    db.execute(sql`
      SELECT p.network, p.external_id AS id, p.path, p.author_username AS author, left(p.text, 140) AS text,
        max(m.views) - min(m.views) AS gained, max(m.views) AS views
      FROM metric_snapshots m JOIN posts p ON p.id = m.post_id
      WHERE m.at >= ${since} AND m.views IS NOT NULL ${onNetwork(sql`p.network`)}
      GROUP BY p.id HAVING max(m.views) > min(m.views) ORDER BY gained DESC LIMIT 10`),
    db.execute(sql`
      SELECT ${day(sql`r.started_at`)} AS day, count(*) FILTER (WHERE r.ok) AS ok, count(*) FILTER (WHERE NOT r.ok) AS failed,
        coalesce(sum(r.posts), 0) AS posts
      FROM crawl_runs r WHERE r.started_at >= ${since} ${onNetwork(sql`r.network`)} GROUP BY 1`),
  ])

// The topics being collected (scheduled searches): each one's posts by day.
const topicQueries = async (db: Database, { network, since, day }: Scope) => {
  const queries = await db.execute<{ q: string }>(sql`
    SELECT DISTINCT ON (lower(params->>'q')) params->>'q' AS q FROM crawl_targets
    WHERE source = 'schedule' AND kind = 'search' AND params->>'q' IS NOT NULL ORDER BY lower(params->>'q'), id`)
  return Promise.all(
    [...queries].map(async (topic) => {
      const { conditions } = postFilter({ query: String(topic.q), network })
      const where = sql.join(
        [sql`p.created_at >= ${since}`, ...conditions.filter((condition): condition is SQL => condition !== null)],
        sql` AND `,
      )
      const rows = await db.execute(sql`SELECT ${day(sql`p.created_at`)} AS day, count(*) AS posts FROM posts p WHERE ${where} GROUP BY 1`)
      return { query: String(topic.q), days: [...rows].map((row) => ({ day: String(row.day), posts: int(row.posts) })) }
    }),
  )
}

type FollowerRow = {
  network: string
  username: string
  name: string | null
  avatar_url: string | null
  points: { day: string; followers: number | string }[]
}

const toFollowers = (rows: Iterable<Record<string, unknown>>) =>
  rowsAs<FollowerRow>(rows).map((row) => ({
    network: String(row.network),
    username: String(row.username),
    name: row.name ?? null,
    avatar_url: row.avatar_url ?? null,
    points: row.points.map((point) => ({ day: point.day, followers: int(point.followers) })),
  }))

type GrowingRow = { network: string; id: string; path: string; author: string | null; text: string | null; gained: string; views: string }

const toGrowing = (rows: Iterable<Record<string, unknown>>) =>
  rowsAs<GrowingRow>(rows).map((row) => ({
    network: String(row.network),
    id: String(row.id),
    path: String(row.path),
    author: row.author ?? null,
    text: row.text ?? '',
    gained: int(row.gained),
    views: int(row.views),
  }))

export const statsOverview = async (db: Database, userId: string, query: StatsQuery): Promise<Stats> => {
  const scope = scopeOf(query)
  const [[dayList, totals, daily, origins, hashtags, hours, engagement], [followers, growing, runs], topics] = await Promise.all([
    contentQueries(db, scope),
    growthQueries(db, userId, scope),
    topicQueries(db, scope),
  ])
  const total = totals[0] ?? {}
  return {
    days: [...dayList].map((row) => String(row.day)),
    totals: {
      posts: int(total.posts),
      new_posts: int(total.new_posts),
      profiles: int(total.profiles),
      hashtags: int(total.hashtags),
      deleted: int(total.deleted),
    },
    daily: [...daily].map((row) => ({ day: String(row.day), network: String(row.network), posts: int(row.posts) })),
    origins: [...origins].map((row) => ({ kind: String(row.kind), posts: int(row.posts) })),
    hashtags: [...hashtags].map((row) => ({ tag: String(row.tag), posts: int(row.posts) })),
    hours: [...hours].map((row) => ({ dow: int(row.dow), hour: int(row.hour), posts: int(row.posts) })),
    engagement: [...engagement].map((row) => ({
      network: String(row.network),
      posts: int(row.posts),
      likes: row.likes == null ? null : int(row.likes),
      views: row.views == null ? null : int(row.views),
    })),
    topics,
    followers: toFollowers(followers),
    growing: toGrowing(growing),
    runs: [...runs].map((row) => ({ day: String(row.day), ok: int(row.ok), failed: int(row.failed), posts: int(row.posts) })),
  }
}
