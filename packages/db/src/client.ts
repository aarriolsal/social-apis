// The connection to PostgreSQL: DATABASE_URL (without the password) plus the password in
// DATABASE_PASSWORD_FILE (a file only the app's user can read), or in the URL itself.

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { SQL } from 'bun'
import { drizzle } from 'drizzle-orm/bun-sql'
import { migrate } from 'drizzle-orm/bun-sql/migrator'
import { databaseConfig } from './config'
import * as schema from './schema'

export type Database = ReturnType<typeof drizzle<typeof schema>>

// Bun's driver types the rows of a raw `db.execute` as `Record<string, any>`, whatever the
// query selects: this names, once, the shape the query gives.
export const rowsAs = <Row>(rows: Iterable<Record<string, unknown>>) =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the reason is above: the query, not the driver, says what a row is
  [...rows] as Row[]

// The database or a transaction in it: what runs a query (a transaction's type is Drizzle's own).
export type Executor = Database | Parameters<Parameters<Database['transaction']>[0]>[0]

const MIGRATIONS = resolve(import.meta.dir, '../drizzle')
// Any fixed number: the lock that keeps two instances from migrating at the same time.
const MIGRATION_LOCK = 72_514_001

export const databaseConfigured = () => Boolean(databaseConfig().url)

const password = () => {
  const file = databaseConfig().passwordFile
  if (!file) return undefined
  return readFileSync(file, 'utf8').trim()
}

// Opens the pool, brings the schema up to date (migrations in ../drizzle) and returns the
// database. Two instances starting together take turns migrating.
export const openDatabase = async (url = databaseConfig().url) => {
  if (!url) throw new Error('DATABASE_URL is not set')
  const client = new SQL({ url, password: password(), max: 10, idleTimeout: 30 })
  const lock = await client.reserve()
  try {
    await lock`SELECT pg_advisory_lock(${MIGRATION_LOCK})`
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a reserved connection is a client of its own; Drizzle's types only name the pool
    await migrate(drizzle({ client: lock as unknown as SQL, schema }), { migrationsFolder: MIGRATIONS })
    await lock`SELECT pg_advisory_unlock(${MIGRATION_LOCK})`
  } finally {
    await lock.release()
  }
  return { db: drizzle({ client, schema }), close: () => client.close() }
}
