// The background jobs' list (crawl_targets): what to bring up to date and when. The
// worker (apps/api/src/worker.ts) takes the due ones; two workers never take the same one.

import { sql } from 'drizzle-orm'
import { rowsAs, type Database } from './client'

export type TargetSource = 'follow' | 'seed' | 'discovered' | 'schedule'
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
  name: string | null
  params: Record<string, string>
  // Posts its latest run brought (in lists only).
  last_posts?: number | null
}

export type TargetRow = Omit<Target, 'next_run' | 'last_run' | 'last_ok' | 'size'> & {
  next_run: Date
  last_run: Date | null
  last_ok: Date | null
  size: string | number | null
}

// The first row a query gave as a target (null if none), and all of them.
const firstTarget = (rows: Iterable<Record<string, unknown>>) => {
  const [row] = rowsAs<TargetRow>(rows)
  return row ? toTarget(row) : null
}
export const targetsOf = (rows: Iterable<Record<string, unknown>>) => rowsAs<TargetRow>(rows).map((row) => toTarget(row))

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
    ON CONFLICT (network, kind, lower(key)) WHERE source <> 'schedule' DO UPDATE SET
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
    ON CONFLICT (network, kind, lower(key)) WHERE source <> 'schedule' DO UPDATE SET
      source = CASE WHEN crawl_targets.source = 'follow' THEN 'follow' ELSE excluded.source END,
      state = excluded.state, next_run = now(), fails = 0
      WHERE excluded.source = 'seed' AND crawl_targets.source <> 'follow'
    RETURNING *`)
  return firstTarget(rows)
}

export const removeTarget = (db: Database, target: { network: string; kind: string; key: string }) =>
  db.execute(
    sql`DELETE FROM crawl_targets WHERE network = ${target.network} AND kind = ${target.kind} AND lower(key) = lower(${target.key})
      AND source <> 'schedule'`,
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
  return targetsOf(rows)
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
    SELECT t.*, (SELECT r.posts FROM crawl_runs r WHERE r.target_id = t.id ORDER BY r.started_at DESC LIMIT 1) AS last_posts
    FROM crawl_targets t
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
  return targetsOf(rows)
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
    groups: rowsAs<{ network: string; source: string; state: string; targets: number; due: number; last_ok: Date | null }>(groups).map(
      (row) => ({ ...row, last_ok: row.last_ok?.toISOString() ?? null }),
    ),
    errors: rowsAs<{ network: string; kind: string; key: string; last_error: string; fails: number; last_run: Date }>(errors).map(
      (row) => ({
        ...row,
        last_run: row.last_run.toISOString(),
      }),
    ),
  }
}

// Items of an index mentioned or linked in the kept posts of one of them (`author`) that
// aren't targets yet: what the index can grow with. `links`: the domains of the links that
// name one and the pattern whose first group is its key; `key`: what a valid key looks like.
export const indexCandidates = async (
  db: Database,
  {
    network,
    kind,
    author,
    key,
    links,
    limit,
  }: { network: string; kind: string; author: string; key: string; links: { domains: string[]; pattern: string }; limit: number },
) => {
  const rows = await db.execute<{ username: string; times: number }>(sql`
    WITH found AS (
      SELECT pm.username FROM post_mentions pm JOIN posts p ON p.id = pm.post_id
      WHERE p.network = ${network} AND lower(p.author_username) = lower(${author})
      UNION ALL
      SELECT substring(pl.url FROM ${links.pattern})
      FROM post_links pl JOIN posts p ON p.id = pl.post_id
      WHERE p.network = ${network} AND lower(p.author_username) = lower(${author}) AND pl.domain IN (${sql.join(
        links.domains.map((domain) => sql`${domain}`),
        sql`, `,
      )})
    )
    SELECT username, count(*)::int AS times FROM found
    WHERE username IS NOT NULL AND username ~ ${key} AND lower(username) <> lower(${author})
      AND NOT EXISTS (SELECT 1 FROM crawl_targets t WHERE t.network = ${network} AND t.kind = ${kind} AND lower(t.key) = lower(found.username))
    GROUP BY username ORDER BY times DESC, lower(username), username LIMIT ${limit}`)
  return [...rows]
}

// How many items an index has (not counting rejected ones).
export const indexSize = async (db: Database, network: string) => {
  const rows = await db.execute<{ total: number }>(sql`
    SELECT count(*)::int AS total FROM crawl_targets WHERE network = ${network} AND source IN ('seed', 'discovered') AND state <> 'rejected'`)
  return rows[0].total
}

// ---------------------------------------------------------------- collections set up by hand

// A collection (a network's collector or a kind of item, with its values). The same one
// twice is the one there already.
export const addSchedule = async (
  db: Database,
  schedule: { network: string; kind: string; key: string; name: string; params: Record<string, string>; intervalMinutes: number },
) => {
  const rows = await db.execute<TargetRow>(sql`
    INSERT INTO crawl_targets (network, kind, key, source, state, interval_minutes, name, params)
    VALUES (${schedule.network}, ${schedule.kind}, ${schedule.key}, 'schedule', 'active', ${schedule.intervalMinutes}, ${schedule.name},
      ${JSON.stringify(schedule.params)}::text::jsonb)
    ON CONFLICT (network, kind, lower(key)) WHERE source = 'schedule' DO UPDATE SET
      name = excluded.name, interval_minutes = excluded.interval_minutes, state = 'active', next_run = now()
    RETURNING *`)
  const target = firstTarget(rows)
  if (!target) throw new Error('Saving the schedule gave back no row')
  return target
}

export const getTarget = async (db: Database, id: number) => {
  const rows = await db.execute<TargetRow>(sql`SELECT * FROM crawl_targets WHERE id = ${id}`)
  return firstTarget(rows)
}

// Pauses or resumes one, changes how often it runs or its name.
export const updateTarget = async (
  db: Database,
  id: number,
  change: { state?: 'active' | 'paused'; intervalMinutes?: number; name?: string },
) => {
  const state = change.state ?? null
  const rows = await db.execute<TargetRow>(sql`
    UPDATE crawl_targets SET
      -- A rejected one stays so: it doesn't qualify.
      state = CASE WHEN state = 'rejected' THEN state ELSE coalesce(${state}::text, state) END,
      interval_minutes = coalesce(${change.intervalMinutes ?? null}::int, interval_minutes),
      name = coalesce(${change.name ?? null}::text, name),
      next_run = CASE WHEN ${state}::text = 'active' AND state = 'paused' THEN now() ELSE next_run END
    WHERE id = ${id}
    RETURNING *`)
  return firstTarget(rows)
}

// Due at the next round (a few seconds).
export const runTargetNow = async (db: Database, id: number) => {
  const rows = await db.execute<TargetRow>(sql`
    UPDATE crawl_targets SET next_run = now(), fails = 0, state = CASE WHEN state = 'paused' THEN 'active' ELSE state END
    WHERE id = ${id} RETURNING *`)
  return firstTarget(rows)
}

export const removeTargetById = (db: Database, id: number) => db.execute(sql`DELETE FROM crawl_targets WHERE id = ${id}`)

// What a whole kind of job runs every (follows, an index) when its setting changes.
export const setSourceInterval = (db: Database, sources: TargetSource[], minutes: number) =>
  db.execute(
    sql`UPDATE crawl_targets SET interval_minutes = ${minutes} WHERE source IN (${sql.join(
      sources.map((source) => sql`${source}`),
      sql`, `,
    )})`,
  )
