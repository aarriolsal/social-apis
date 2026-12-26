// What the kept-content tests share: a real PostgreSQL (TEST_DATABASE_URL, a database only for
// tests: it is emptied before each file) and posts like the ones the networks give.

import { afterAll, beforeAll, describe } from 'bun:test'
import { sql } from 'drizzle-orm'
import { openDatabase, type Database } from '../src/client'

// The users are the users service's (apps/users): here only their ids.
export const USER_ID = '0b8e3a52-3f1e-4c55-9d43-8f8d5d1b2c3a'

// A post of NASA on X, from the 11th of December on (by its id), with ten likes.
export const post = (id: string, text: string, extra: Record<string, unknown> = {}) => ({
  network: 'x',
  externalId: id,
  author: { username: 'NASA', name: 'NASA', avatarUrl: 'https://img/nasa.jpg' },
  text,
  createdAt: `2026-12-${String(10 + Number(id)).padStart(2, '0')}T10:00:00Z`,
  path: `/x/status/${id}`,
  media: [],
  likes: 10,
  ...extra,
})

export const contentSuite = (name: string, tests: (db: () => Database) => void) => {
  const url = process.env.TEST_DATABASE_URL
  describe.skipIf(!url)(name, () => {
    let db: Database | null = null
    let close = async () => {}
    beforeAll(async () => {
      const opened = await openDatabase(url)
      ;({ db, close } = opened)
      // Every table, whatever an earlier file (or a restored copy) left in them.
      const tables = await opened.db.execute<{ name: string }>(
        sql`SELECT quote_ident(tablename) AS name FROM pg_tables WHERE schemaname = 'public' AND tablename NOT LIKE 'legacy_%'`,
      )
      await opened.db.execute(sql.raw(`TRUNCATE ${[...tables].map((table) => table.name).join(', ')} CASCADE`))
    })
    afterAll(() => close())
    tests(() => {
      if (!db) throw new Error('contentSuite: the database is not open yet')
      return db
    })
  })
}
