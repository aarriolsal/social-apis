// The background jobs' list (crawl_targets): what to bring up to date and when. The
// worker (apps/api/src/worker.ts) takes the due ones; two workers never take the same one.

import { sql } from 'drizzle-orm'
import type { Database } from './client'

export type TargetSource = 'follow' | 'seed' | 'discovered'
export type TargetState = 'active' | 'pending' | 'rejected' | 'paused'

export type Target = {
  id: number
  network: string
  kind: string
  key: string
  source: TargetSource
  state: TargetState
  interval_minutes: number
  next_run: string
  last_run: string | null
  last_ok: string | null
  last_error: string | null
  fails: number
  cursor: { before?: number | null; pages?: number }
  note: string | null
  size: number | null
}

type TargetRow = Omit<Target, 'next_run' | 'last_run' | 'last_ok' | 'size'> & {
  next_run: Date
  last_run: Date | null
  last_ok: Date | null
  size: string | number | null
}

const toTarget = (row: TargetRow): Target => ({
  ...row,
  // bigserial comes back as a string from raw queries.
  id: Number(row.id),
  next_run: row.next_run.toISOString(),
  last_run: row.last_run?.toISOString() ?? null,
  last_ok: row.last_ok?.toISOString() ?? null,
  size: row.size == null ? null : Number(row.size),
})

// While a job runs, nobody else takes it for this long (then it's due again, if it died).
const LEASE = '10 minutes'
// Failures double the wait, up to this.
const MAX_WAIT_MINUTES = 24 * 60

// What users follow becomes targets (kinds the network can refresh), and targets nobody
// follows any more go (unless also in an index, then they stay as that).
export const syncFollowTargets = async (db: Database, refreshable: Record<string, string[]>, intervalMinutes: number) => {
  const pairs = Object.entries(refreshable).flatMap(([network, kinds]) => kinds.map((kind) => `${network}:${kind}`))
  if (!pairs.length) return
  await db.execute(sql`
    INSERT INTO crawl_targets (network, kind, key, source, state, interval_minutes)
    SELECT DISTINCT ON (f.network, f.kind, lower(f.key)) f.network, f.kind, f.key, 'follow', 'active', ${intervalMinutes}
    FROM follows f WHERE f.network || ':' || f.kind IN (${sql.join(
      pairs.map((pair) => sql`${pair}`),
      sql`, `,
    )})
    ON CONFLICT (network, kind, lower(key)) DO UPDATE SET
      source = 'follow', state = CASE WHEN crawl_targets.state = 'paused' THEN 'paused' ELSE 'active' END,
      interval_minutes = least(crawl_targets.interval_minutes, excluded.interval_minutes)
      WHERE crawl_targets.source <> 'follow'`)
  await db.execute(sql`
    DELETE FROM crawl_targets t WHERE t.source = 'follow'
      AND NOT EXISTS (SELECT 1 FROM follows f WHERE f.network = t.network AND f.kind = t.kind AND lower(f.key) = lower(t.key))`)
}

// Adds something to an index (by hand or found). Already there: left as it is, except
// that adding by hand revives a rejected or found one.
export const addTarget = async (
  db: Database,
  target: {
    network: string
    kind: string
    key: string
    source: TargetSource
    state?: TargetState
    intervalMinutes: number
    note?: string | null
  },
) => {
  const rows = await db.execute<TargetRow>(sql`
    INSERT INTO crawl_targets (network, kind, key, source, state, interval_minutes, note)
    VALUES (${target.network}, ${target.kind}, ${target.key}, ${target.source}, ${target.state ?? 'active'}, ${target.intervalMinutes}, ${target.note ?? null})
    ON CONFLICT (network, kind, lower(key)) DO UPDATE SET
      source = CASE WHEN crawl_targets.source = 'follow' THEN 'follow' ELSE excluded.source END,
      state = excluded.state, next_run = now(), fails = 0
      WHERE excluded.source = 'seed' AND crawl_targets.source <> 'follow'
    RETURNING *`)
  return rows[0] ? toTarget(rows[0] as TargetRow) : null
}

export const removeTarget = (db: Database, target: { network: string; kind: string; key: string }) =>
  db.execute(
    sql`DELETE FROM crawl_targets WHERE network = ${target.network} AND kind = ${target.kind} AND lower(key) = lower(${target.key})`,
  )

// Takes up to `limit` due jobs (of `networks`), oldest due first, leasing them.
export const claimDue = async (db: Database, limit: number, networks: string[]) => {
  if (!networks.length) return []
  const rows = await db.execute<TargetRow>(sql`
    UPDATE crawl_targets SET next_run = now() + ${LEASE}::interval, last_run = now()
    WHERE id IN (
      SELECT id FROM crawl_targets
      WHERE state IN ('active', 'pending') AND next_run <= now() AND network IN (${sql.join(
        networks.map((network) => sql`${network}`),
        sql`, `,
      )})
      ORDER BY next_run LIMIT ${limit} FOR UPDATE SKIP LOCKED
    )
    RETURNING *`)
  return [...rows].map((row) => toTarget(row as TargetRow))
}

// Notes how a job went and when it's due again.
export const finishTarget = async (
  db: Database,
  id: number,
  result: {
    ok: boolean
    error?: string | null
    cursor?: Target['cursor']
    state?: TargetState
    size?: number | null
    note?: string | null
    // Due again this soon instead of its interval (e.g. while its history is being read).
    delayMinutes?: number
  },
) => {
  await db.execute(sql`
    UPDATE crawl_targets SET
      fails = CASE WHEN ${result.ok} THEN 0 ELSE fails + 1 END,
      last_ok = CASE WHEN ${result.ok} THEN now() ELSE last_ok END,
      last_error = ${result.ok ? null : (result.error ?? 'failed').slice(0, 500)},
      cursor = coalesce(${result.cursor ? JSON.stringify(result.cursor) : null}::text::jsonb, cursor),
      state = coalesce(${result.state ?? null}, state),
      size = coalesce(${result.size ?? null}, size),
      note = coalesce(${result.note ?? null}, note),
      next_run = now() + make_interval(mins => coalesce(${result.delayMinutes ?? null}::int,
        least(${MAX_WAIT_MINUTES}, interval_minutes * power(2, CASE WHEN ${result.ok} THEN 0 ELSE least(fails + 1, 10) END))::int))
    WHERE id = ${id}`)
}

// The targets of a network (and source), for the index's page.
export const listTargets = async (db: Database, { network, sources }: { network?: string | null; sources?: TargetSource[] } = {}) => {
  const rows = await db.execute<TargetRow>(sql`
    SELECT * FROM crawl_targets
    WHERE true ${network ? sql`AND network = ${network}` : sql``}
      ${
        sources?.length
          ? sql`AND source IN (${sql.join(
              sources.map((source) => sql`${source}`),
              sql`, `,
            )})`
          : sql``
      }
    ORDER BY state = 'rejected', size DESC NULLS LAST, key
    LIMIT 2000`)
  return [...rows].map((row) => toTarget(row as TargetRow))
}

// How the jobs are going: by network, source and state; and the latest errors.
export const jobStats = async (db: Database) => {
  const [groups, errors] = await Promise.all([
    db.execute<{ network: string; source: string; state: string; targets: number; due: number; last_ok: Date | null }>(sql`
      SELECT network, source, state, count(*)::int AS targets, count(*) FILTER (WHERE next_run <= now())::int AS due, max(last_ok) AS last_ok
      FROM crawl_targets GROUP BY network, source, state ORDER BY network, source, state`),
    db.execute<{ network: string; kind: string; key: string; last_error: string; fails: number; last_run: Date }>(sql`
      SELECT network, kind, key, last_error, fails, last_run FROM crawl_targets WHERE last_error IS NOT NULL ORDER BY last_run DESC LIMIT 10`),
  ])
  return {
    groups: [...groups].map((row) => ({ ...row, last_ok: (row.last_ok as Date | null)?.toISOString() ?? null })),
    errors: [...errors].map((row) => ({ ...row, last_run: (row.last_run as Date).toISOString() })),
  }
}

// Telegram channels mentioned or linked in a channel's kept posts that aren't targets yet:
// what an index can grow with.
export const telegramCandidates = async (db: Database, channel: string, limit: number) => {
  const rows = await db.execute<{ username: string; times: number }>(sql`
    WITH found AS (
      SELECT pm.username FROM post_mentions pm JOIN posts p ON p.id = pm.post_id
      WHERE p.network = 'telegram' AND lower(p.author_username) = lower(${channel})
      UNION ALL
      SELECT substring(pl.url FROM '^https?://(?:t|telegram)\\.me/(?:s/)?([A-Za-z][A-Za-z0-9_]{3,31})(?:[/?#]|$)')
      FROM post_links pl JOIN posts p ON p.id = pl.post_id
      WHERE p.network = 'telegram' AND lower(p.author_username) = lower(${channel}) AND pl.domain IN ('t.me', 'telegram.me')
    )
    SELECT username, count(*)::int AS times FROM found
    WHERE username IS NOT NULL AND username ~ '^[A-Za-z][A-Za-z0-9_]{3,31}$' AND lower(username) <> lower(${channel})
      AND NOT EXISTS (SELECT 1 FROM crawl_targets t WHERE t.network = 'telegram' AND t.kind = 'profile' AND lower(t.key) = lower(found.username))
    GROUP BY username ORDER BY times DESC LIMIT ${limit}`)
  return [...rows]
}

// How many channels an index has (not counting rejected ones).
export const indexSize = async (db: Database, network: string) => {
  const rows = await db.execute<{ total: number }>(sql`
    SELECT count(*)::int AS total FROM crawl_targets WHERE network = ${network} AND source IN ('seed', 'discovered') AND state <> 'rejected'`)
  return rows[0].total
}
