// Connects this process's APIs to the database: what passes through them (the `store` of
// each endpoint) is kept. Used by each network's service and by the gateway.

import { setRecorder } from '@social-apis/core/server'
import { registerCheck } from '@social-apis/service-kit'
import { sql } from 'drizzle-orm'
import { databaseConfigured, openDatabase, type Database } from './client'
import { storeContent } from './content'

const RETRY_MS = 10_000

// Opens the database in the background (trying again until it answers) and, once open,
// keeps content. Resolves the database for whoever also needs it. Without DATABASE_URL,
// does nothing.
export const startRecorder = (onReady?: (db: Database) => void) => {
  if (!databaseConfigured()) return
  // The heartbeat tells whether it answers: unknown during the first attempt (starting), then
  // failing until it's open.
  let open: Database | null = null
  let tried = false
  registerCheck('database', async () => (open ? open.execute(sql`SELECT 1`).then(() => true) : tried ? false : undefined))
  const attempt = () =>
    openDatabase()
      .then(({ db }) => {
        open = db
        setRecorder((records) => storeContent(db, records))
        onReady?.(db)
        console.log('Database ready: content passing through is kept')
      })
      .catch((error: unknown) => {
        tried = true
        console.error(
          `Database not available (${error instanceof Error ? error.message : String(error)}); trying again in ${RETRY_MS / 1000} s`,
        )
        setTimeout(() => void attempt(), RETRY_MS)
      })
  void attempt()
}
