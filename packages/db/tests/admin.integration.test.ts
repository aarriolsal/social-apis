// Against a real PostgreSQL: set TEST_DATABASE_URL (a database only for tests: it is
// emptied) and DATABASE_PASSWORD_FILE if needed. Skipped without it.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { sql } from 'drizzle-orm'
import { openDatabase, type Database } from '../src/client'
import {
  appSettingsOf,
  databaseSize,
  deleteContent,
  emptiableTables,
  emptyTable,
  listAudit,
  recordAudit,
  resetDatabase,
  setAppSetting,
  tableCascades,
} from '../src/admin'
import { follow, listLibrary } from '../src/library'

// The users are the users service's (apps/users): here only their ids.
const ADMIN = { id: '0b8e3a52-3f1e-4c55-9d43-8f8d5d1b2c3a', username: 'admin' }
const OTHER = '1c8e3a52-3f1e-4c55-9d43-8f8d5d1b2c3a'

const url = process.env.TEST_DATABASE_URL

describe.skipIf(!url)('database', () => {
  let db: Database
  let close: () => Promise<void>
  let userId: string

  beforeAll(async () => {
    ;({ db, close } = await openDatabase(url))
    // Every table, whatever an earlier run (or a restored copy) left in them.
    const tables = await db.execute<{ name: string }>(
      sql`SELECT quote_ident(tablename) AS name FROM pg_tables WHERE schemaname = 'public' AND tablename NOT LIKE 'legacy_%'`,
    )
    await db.execute(sql.raw(`TRUNCATE ${[...tables].map((table) => table.name).join(', ')} CASCADE`))
    userId = ADMIN.id
  })
  afterAll(() => close())

  const profile = { network: 'x', kind: 'profile', key: 'NASA', label: '@NASA', path: '/x/@NASA' }

  test('the administration writes down what it does, keeps settings and measures the tables', async () => {
    const admin = ADMIN
    await recordAudit(db, { user: admin, action: 'table.empty', target: 'visits', ok: true })
    await recordAudit(db, { user: admin, action: 'network.disable', target: 'x', details: { reason: 'test' }, ok: false })
    const entries = await listAudit(db)
    expect(entries.map((entry) => [entry.action, entry.ok, entry.username])).toEqual([
      ['network.disable', false, 'admin'],
      ['table.empty', true, 'admin'],
    ])
    expect((await listAudit(db, { before: entries[0].id })).map((entry) => entry.action)).toEqual(['table.empty'])
    await setAppSetting(db, 'disabled_networks', ['x'], admin.id)
    await setAppSetting(db, 'disabled_networks', [], admin.id)
    expect(await appSettingsOf(db)).toEqual({ disabled_networks: [] })
    const size = await databaseSize(db)
    expect(size.bytes).toBeGreaterThan(0)
    expect(size.tables.find((table) => table.name === 'audit_log')?.rows).toBe(2)
    expect(size.tables.some((table) => table.name.startsWith('__'))).toBe(false)
  })

  test('tables can be emptied, never the old users and roles', async () => {
    const emptiable = await emptiableTables(db)
    expect(emptiable).toContain('posts')
    expect(emptiable).not.toContain('legacy_users')
    expect(emptiable).not.toContain('legacy_roles')
    expect((await tableCascades(db)).profiles).toContain('posts')
    expect(await emptyTable(db, 'legacy_users')).toBeNull()
    expect(await emptyTable(db, 'nope; DROP TABLE users')).toBeNull()
    await follow(db, userId, profile)
    expect((await emptyTable(db, 'follows'))?.table).toBe('follows')
    expect(await listLibrary(db, userId, 'favorites')).toEqual([])
  })

  test('deleting the content keeps what users follow; resetting keeps only the old users and roles', async () => {
    await follow(db, userId, profile)
    await deleteContent(db)
    expect((await listLibrary(db, userId, 'favorites')).length).toBeGreaterThan(0)
    const emptied = await resetDatabase(db)
    expect(emptied).toContain('follows')
    expect(await listLibrary(db, userId, 'favorites')).toEqual([])
    expect(emptied).not.toContain('legacy_users')
  })
})
