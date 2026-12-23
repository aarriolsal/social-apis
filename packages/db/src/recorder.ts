// Connects this process's APIs to the database: what passes through them (the `store` of
// each endpoint) is kept. Used by each network's service and by the gateway.

import { setRecorder } from '@social-apis/core/server'
import { databaseConfigured, openDatabase, type Database } from './client'
import { storeContent } from './content'

const RETRY_MS = 10_000

// Opens the database in the background (trying again until it answers) and, once open,
// keeps content. Resolves the database for whoever also needs it. Without DATABASE_URL,
// does nothing.
export const startRecorder = (onReady?: (db: Database) => void) => {
  if (!databaseConfigured()) return
  const attempt = () =>
    openDatabase()
      .then(({ db }) => {
        setRecorder((records) => storeContent(db, records))
        onReady?.(db)
        console.log('Database ready: content passing through is kept')
      })
      .catch((error: unknown) => {
        console.error(`Database not available (${error instanceof Error ? error.message : error}); trying again in ${RETRY_MS / 1000} s`)
        setTimeout(attempt, RETRY_MS)
      })
  void attempt()
}
