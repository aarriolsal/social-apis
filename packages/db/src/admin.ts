// The administration's side of the database: what the administrators did (audit_log), the
// app's settings (app_settings) and how big everything is.

import { desc, lt, sql } from 'drizzle-orm'
import type { Database } from './client'
import { appSettings, auditLog } from './schema'

// ---------------------------------------------------------------- audit

export type AuditEntry = {
  id: number
  at: string
  user_id: string | null
  username: string
  action: string
  target: string | null
  details: Record<string, unknown>
  ok: boolean
}

export const recordAudit = async (
  db: Database,
  entry: { user: { id: string; username: string }; action: string; target?: string | null; details?: Record<string, unknown>; ok: boolean },
) => {
  await db.insert(auditLog).values({
    userId: entry.user.id,
    username: entry.user.username,
    action: entry.action,
    target: entry.target ?? null,
    details: entry.details ?? {},
    ok: entry.ok,
  })
}

// Newest first, `limit` at a time; `before`: the id after which to go on.
export const listAudit = async (db: Database, { limit = 50, before }: { limit?: number; before?: number } = {}): Promise<AuditEntry[]> => {
  const rows = await db
    .select()
    .from(auditLog)
    .where(before ? lt(auditLog.id, before) : undefined)
    .orderBy(desc(auditLog.id))
    .limit(limit)
  return rows.map((row) => ({
    id: row.id,
    at: row.at.toISOString(),
    user_id: row.userId,
    username: row.username,
    action: row.action,
    target: row.target,
    details: row.details,
    ok: row.ok,
  }))
}

// ---------------------------------------------------------------- settings

export const appSettingsOf = async (db: Database): Promise<Record<string, unknown>> =>
  Object.fromEntries((await db.select().from(appSettings)).map((row) => [row.key, row.value]))

export const setAppSetting = async (db: Database, key: string, value: unknown, userId: string | null) => {
  await db
    .insert(appSettings)
    .values({ key, value, updatedBy: userId })
    .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date(), updatedBy: userId } })
}

// ---------------------------------------------------------------- size

export type TableSize = { name: string; rows: number; approximate: boolean; bytes: number }

// Counting a big table takes long: past this, PostgreSQL's estimate.
const EXACT_UP_TO = 200_000

export const databaseSize = async (db: Database): Promise<{ name: string; bytes: number; tables: TableSize[] }> => {
  const [total] = await db.execute<{ name: string; bytes: string }>(
    sql`SELECT current_database() AS name, pg_database_size(current_database()) AS bytes`,
  )
  const tables = await db.execute<{ name: string; estimate: string; bytes: string }>(sql`
    SELECT c.relname AS name, c.reltuples::bigint AS estimate, pg_total_relation_size(c.oid) AS bytes
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname NOT LIKE '\\_\\_%'
    ORDER BY pg_total_relation_size(c.oid) DESC`)
  const sizes = await Promise.all(
    tables.map(async (table) => {
      const estimate = Number(table.estimate)
      if (estimate > EXACT_UP_TO) return { name: table.name, rows: estimate, approximate: true, bytes: Number(table.bytes) }
      const [row] = await db.execute<{ total: string }>(sql`SELECT count(*) AS total FROM ${sql.identifier(table.name)}`)
      return { name: table.name, rows: Number(row.total), approximate: false, bytes: Number(table.bytes) }
    }),
  )
  return { name: total.name, bytes: Number(total.bytes), tables: sizes }
}

// ---------------------------------------------------------------- summary

// The users by kind, and how the jobs went in the last day.
export const adminSummary = async (db: Database) => {
  const [users] = await db.execute<{ total: string; admins: string; disabled: string }>(sql`
    SELECT count(*) AS total, count(*) FILTER (WHERE role = 'admin' AND disabled_at IS NULL) AS admins,
      count(*) FILTER (WHERE disabled_at IS NOT NULL) AS disabled FROM users`)
  const [runs] = await db.execute<{ ok: string; failed: string; last: Date | string | null }>(sql`
    SELECT count(*) FILTER (WHERE ok) AS ok, count(*) FILTER (WHERE NOT ok) AS failed, max(started_at) AS last
    FROM crawl_runs WHERE started_at > now() - interval '24 hours'`)
  return {
    users: { total: Number(users.total), admins: Number(users.admins), disabled: Number(users.disabled) },
    runs: { ok: Number(runs.ok), failed: Number(runs.failed), last: runs.last ? new Date(runs.last).toISOString() : null },
  }
}

// ---------------------------------------------------------------- emptying

// Never emptied from the administration: everything personal hangs from the users.
const KEPT_TABLES = ['users']
// What the networks brought (not what users follow, their history or the jobs).
const CONTENT_TABLES = ['posts', 'profiles', 'hashtags', 'metric_snapshots']

// The app's tables (in `public`), and which others empty with each (those pointing to it,
// and so on): TRUNCATE … CASCADE empties them too.
export const tableCascades = async (db: Database): Promise<Record<string, string[]>> => {
  const tables = (
    await db.execute<{ name: string }>(sql`
    SELECT c.relname AS name FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'`)
  ).map((row) => row.name)
  const links = await db.execute<{ child: string; parent: string }>(sql`
    SELECT child.relname AS child, parent.relname AS parent FROM pg_constraint k
    JOIN pg_class child ON child.oid = k.conrelid JOIN pg_class parent ON parent.oid = k.confrelid
    JOIN pg_namespace n ON n.oid = child.relnamespace
    WHERE k.contype = 'f' AND n.nspname = 'public' AND child.oid <> parent.oid`)
  const cascades = (table: string, seen = new Set<string>()): string[] => {
    for (const link of links)
      if (link.parent === table && !seen.has(link.child)) {
        seen.add(link.child)
        cascades(link.child, seen)
      }
    return [...seen].filter((name) => name !== table)
  }
  return Object.fromEntries(tables.map((table) => [table, cascades(table).sort()]))
}

// Whether a table can be emptied: one of the app's, not the users (nor one their removal
// would reach).
export const emptiableTables = async (db: Database) => {
  const cascades = await tableCascades(db)
  return Object.keys(cascades).filter(
    (table) => !KEPT_TABLES.includes(table) && !cascades[table].some((child) => KEPT_TABLES.includes(child)),
  )
}

// Empties a table (and what hangs from it). `null`: not one that can be emptied.
export const emptyTable = async (db: Database, table: string) => {
  if (!(await emptiableTables(db)).includes(table)) return null
  const cascades = (await tableCascades(db))[table]
  await db.execute(sql`TRUNCATE ${sql.identifier(table)} RESTART IDENTITY CASCADE`)
  return { table, cascades }
}

// Every post, profile, hashtag and metric kept (users, what they follow, their history and the
// jobs stay).
export const deleteContent = async (db: Database) => {
  await db.execute(
    sql`TRUNCATE ${sql.join(
      CONTENT_TABLES.map((table) => sql.identifier(table)),
      sql`, `,
    )} RESTART IDENTITY CASCADE`,
  )
}

// Everything but the users (and so their accounts, which aren't in the database): what they
// follow, their history, the content, the jobs, the settings and the audit log.
export const resetDatabase = async (db: Database) => {
  const tables = await emptiableTables(db)
  if (tables.length)
    await db.execute(
      sql`TRUNCATE ${sql.join(
        tables.map((table) => sql.identifier(table)),
        sql`, `,
      )} RESTART IDENTITY CASCADE`,
    )
  await db.execute(sql`UPDATE users SET settings = '{}'::jsonb`)
  return tables
}

// Reclaims the room of what was deleted and refreshes the planner's numbers.
export const vacuumDatabase = async (db: Database) => {
  await db.execute(sql`VACUUM (ANALYZE)`)
}
