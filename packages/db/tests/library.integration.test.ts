// Against a real PostgreSQL: set TEST_DATABASE_URL (a database only for tests: it is
// emptied) and DATABASE_PASSWORD_FILE if needed. Skipped without it.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { sql } from 'drizzle-orm'
import { openDatabase, type Database } from '../src/client'
import {
  clearFollows,
  clearHistory,
  follow,
  HISTORY_LIMIT,
  forgetUserData,
  importLibrary,
  listLibrary,
  recordVisit,
  removeVisit,
  unfollow,
} from '../src/library'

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

  test('follows once per item, ignoring case, and unfollows', async () => {
    await follow(db, userId, profile)
    await follow(db, userId, { ...profile, key: 'nasa', label: '@nasa' })
    const items = await listLibrary(db, userId, 'favorites')
    expect(items.map((item) => item.label)).toEqual(['@nasa'])
    await unfollow(db, userId, { network: 'x', kind: 'profile', key: 'Nasa' })
    expect(await listLibrary(db, userId, 'favorites')).toEqual([])
  })

  test('each user has their own, and a deleted user’s go', async () => {
    await follow(db, OTHER, profile)
    await recordVisit(db, OTHER, { ...profile, at: 1_000 })
    expect(await listLibrary(db, userId, 'favorites')).toEqual([])
    expect((await listLibrary(db, OTHER, 'favorites')).length).toBe(1)
    await forgetUserData(db, OTHER)
    await forgetUserData(db, OTHER)
    expect(await listLibrary(db, OTHER, 'favorites')).toEqual([])
    expect(await listLibrary(db, OTHER, 'history')).toEqual([])
  })

  test('history: newest first, filtered by network, removable', async () => {
    await recordVisit(db, userId, { ...profile, at: 1_000 })
    await recordVisit(db, userId, { network: 'tiktok', kind: 'profile', key: 'nasa', label: '@nasa', path: '/tiktok/@nasa', at: 2_000 })
    await recordVisit(db, userId, { ...profile, at: 3_000 })
    expect((await listLibrary(db, userId, 'history')).map((item) => [item.network, item.at])).toEqual([
      ['x', 3_000],
      ['tiktok', 2_000],
    ])
    expect((await listLibrary(db, userId, 'history', ['tiktok'])).length).toBe(1)
    await removeVisit(db, userId, { network: 'tiktok', kind: 'profile', key: 'NASA' })
    await clearHistory(db, userId, ['x'])
    expect(await listLibrary(db, userId, 'history')).toEqual([])
  })

  test('follows: unfollowing everything of some networks leaves the others', async () => {
    const item = (network: string, key: string) => ({ network, kind: 'profile', key, label: key, path: `/${network}/${key}` })
    await follow(db, userId, item('x', 'a'))
    await follow(db, userId, item('x', 'b'))
    await follow(db, userId, item('threads', 'c'))
    await clearFollows(db, userId, ['x'])
    expect((await listLibrary(db, userId, 'favorites')).map((each) => each.key)).toEqual(['c'])
    await clearFollows(db, userId, ['threads'])
    expect(await listLibrary(db, userId, 'favorites')).toEqual([])
  })

  test('history: a search keeps the account it was made with (the last one)', async () => {
    const search = { network: 'x', kind: 'search', key: 'navidad', label: '«navidad»', path: '/x/search?q=navidad' }
    await recordVisit(db, userId, { ...search, account: 'first', at: 1_000 })
    await recordVisit(db, userId, { ...search, account: 'second', at: 2_000 })
    await recordVisit(db, userId, {
      network: 'threads',
      kind: 'search',
      key: 'hola',
      label: '«hola»',
      path: '/threads/search?q=hola',
      at: 3_000,
    })
    const history = await listLibrary(db, userId, 'history')
    expect(history.map((item) => [item.key, item.account])).toEqual([
      ['hola', null],
      ['navidad', 'second'],
    ])
    // What is followed has no account.
    await follow(db, userId, search)
    expect('account' in (await listLibrary(db, userId, 'favorites'))[0]).toBe(false)
    await clearHistory(db, userId, ['x', 'threads'])
    await unfollow(db, userId, search)
  })

  test(`history keeps the latest ${HISTORY_LIMIT}`, async () => {
    for (let index = 0; index <= HISTORY_LIMIT; index++)
      await recordVisit(db, userId, {
        network: 'x',
        kind: 'post',
        key: String(index),
        label: String(index),
        path: `/x/status/${index}`,
        at: index + 1,
      })
    const history = await listLibrary(db, userId, 'history')
    expect(history.length).toBe(HISTORY_LIMIT)
    expect(history.at(-1)?.key).toBe('1')
    await clearHistory(db, userId, ['x'])
  }, 60_000)

  test('imports what a browser had, twice without duplicates', async () => {
    const stored = { favorites: [{ ...profile, at: 5_000 }], history: [{ ...profile, at: 6_000 }] }
    await importLibrary(db, userId, stored)
    await importLibrary(db, userId, stored)
    expect((await listLibrary(db, userId, 'favorites')).map((item) => item.at)).toEqual([5_000])
    expect((await listLibrary(db, userId, 'history')).map((item) => item.at)).toEqual([6_000])
  })
})
