// The auth service's connection: its own database and its own PostgreSQL user (DATABASE_URL
// without the password, and DATABASE_PASSWORD_FILE), which can't reach the main database.

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { SQL } from 'bun'
import { drizzle } from 'drizzle-orm/bun-sql'
import { migrate } from 'drizzle-orm/bun-sql/migrator'
import { authConfig } from './config'
import * as schema from './schema'

export type AuthDatabase = ReturnType<typeof drizzle<typeof schema>>

const MIGRATIONS = resolve(import.meta.dir, '../drizzle')
// Any fixed number (not the main database's): two copies starting together take turns.
const MIGRATION_LOCK = 72_514_003

export const readPassword = (file = authConfig().databasePasswordFile) => (file ? readFileSync(file, 'utf8').trim() : undefined)

export const openAuthDatabase = async (url = authConfig().databaseUrl, password = readPassword()) => {
  if (!url) throw new Error('DATABASE_URL is not set')
  const client = new SQL({ url, password, max: 5, idleTimeout: 30 })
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
