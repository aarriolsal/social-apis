// The background jobs' runs: each one kept, listed and pruned, and the collection's summary.
import { sql } from 'drizzle-orm'
import { rowsAs, type Database } from './client'
import { targetsOf, type Target, type TargetRow, type TargetSource } from './jobs'

export type Run = {
  id: number
  target_id: number | null
  network: string
  kind: string
  key: string
  source: TargetSource
  name: string | null
  started_at: string
  duration_ms: number
  ok: boolean
  posts: number
  error: string | null
}

type RunRow = Omit<Run, 'started_at' | 'id' | 'target_id'> & { id: string | number; target_id: string | number | null; started_at: Date }

export const recordRun = (db: Database, run: { target: Target; startedAt: Date; ok: boolean; posts: number; error?: string | null }) =>
  db.execute(sql`
    INSERT INTO crawl_runs (target_id, network, kind, key, source, name, started_at, duration_ms, ok, posts, error)
    VALUES (${run.target.id}, ${run.target.network}, ${run.target.kind}, ${run.target.key}, ${run.target.source}, ${run.target.name},
      ${run.startedAt.toISOString()}, ${Date.now() - run.startedAt.getTime()}, ${run.ok}, ${run.posts}, ${run.error?.slice(0, 500) ?? null})`)

// The latest runs (of a network, a job, or only failed ones), newest first.
export const listRuns = async (
  db: Database,
  {
    network,
    target,
    failed,
    limit = 50,
    offset = 0,
  }: { network?: string | null; target?: number | null; failed?: boolean; limit?: number; offset?: number } = {},
) => {
  const where = sql.join(
    [
      sql`true`,
      ...(network ? [sql`network = ${network}`] : []),
      ...(target ? [sql`target_id = ${target}`] : []),
      ...(failed ? [sql`NOT ok`] : []),
    ],
    sql` AND `,
  )
  const [rows, total] = await Promise.all([
    db.execute(sql`
      SELECT * FROM crawl_runs WHERE ${where} ORDER BY started_at DESC
      LIMIT ${Math.min(Math.max(limit, 1), 200)} OFFSET ${Math.max(offset, 0)}`),
    db.execute<{ total: number }>(sql`SELECT count(*)::int AS total FROM crawl_runs WHERE ${where}`),
  ])
  return {
    total: total[0].total,
    runs: rowsAs<RunRow>(rows).map((row): Run => {
      return {
        ...row,
        id: Number(row.id),
        target_id: row.target_id == null ? null : Number(row.target_id),
        started_at: row.started_at.toISOString(),
      }
    }),
  }
}

export const pruneRuns = async (db: Database, days: number) =>
  (await db.execute(sql`DELETE FROM crawl_runs WHERE started_at < now() - make_interval(days => ${days}) RETURNING 1`)).length

// For the summary: posts kept per day (two weeks), today's runs, the posts first seen today
// of followed profiles, and what comes next.
export const collectionStats = async (db: Database) => {
  const [days, today, followed, deleted, next] = await Promise.all([
    db.execute<{ day: string; posts: number }>(sql`
      SELECT to_char(d, 'YYYY-MM-DD') AS day, (SELECT count(*)::int FROM posts p WHERE p.first_seen >= d AND p.first_seen < d + interval '1 day') AS posts
      FROM generate_series(date_trunc('day', now()) - interval '13 days', date_trunc('day', now()), interval '1 day') AS d ORDER BY d`),
    db.execute<{ runs: number; failed: number; posts: number }>(sql`
      SELECT count(*)::int AS runs, count(*) FILTER (WHERE NOT ok)::int AS failed, coalesce(sum(posts), 0)::int AS posts
      FROM crawl_runs WHERE started_at >= date_trunc('day', now())`),
    db.execute<{ network: string; posts: number }>(sql`
      SELECT p.network, count(*)::int AS posts FROM posts p
      WHERE p.first_seen >= date_trunc('day', now())
        AND EXISTS (SELECT 1 FROM follows f WHERE f.network = p.network AND f.kind = 'profile' AND lower(f.key) = lower(p.author_username))
      GROUP BY p.network ORDER BY posts DESC`),
    db.execute<{ posts: number }>(sql`SELECT count(*)::int AS posts FROM posts WHERE deleted_at >= date_trunc('day', now())`),
    db.execute<TargetRow>(sql`
      SELECT * FROM crawl_targets WHERE state IN ('active', 'pending') ORDER BY next_run LIMIT 6`),
  ])
  return {
    days: [...days],
    today: today[0],
    deleted_today: Number(deleted[0]?.posts ?? 0),
    followed_today: [...followed].map((row) => ({ network: String(row.network), posts: Number(row.posts) })),
    next: targetsOf(next),
  }
}
