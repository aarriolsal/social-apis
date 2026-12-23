// Against a real PostgreSQL: set TEST_DATABASE_URL (a database only for tests: it is
// emptied) and DATABASE_PASSWORD_FILE if needed. Skipped without it.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { sql } from 'drizzle-orm'
import { openDatabase, type Database } from './client'
import { clearHistory, follow, HISTORY_LIMIT, importLibrary, listLibrary, recordVisit, removeVisit, unfollow } from './library'
import { createUser, defaultUser } from './users'

const url = process.env.TEST_DATABASE_URL

describe.skipIf(!url)('database', () => {
  let db: Database
  let close: () => Promise<void>
  let userId: string

  beforeAll(async () => {
    ;({ db, close } = await openDatabase(url))
    await db.execute(sql`TRUNCATE users CASCADE`)
    userId = (await defaultUser(db)).id
  })
  afterAll(() => close())

  const profile = { network: 'x', kind: 'profile', key: 'NASA', label: '@NASA', path: '/x/@NASA' }

  test('there is one default user', async () => {
    expect((await defaultUser(db)).id).toBe(userId)
  })

  test('follows once per item, ignoring case, and unfollows', async () => {
    await follow(db, userId, profile)
    await follow(db, userId, { ...profile, key: 'nasa', label: '@nasa' })
    const items = await listLibrary(db, userId, 'favorites')
    expect(items.map((item) => item.label)).toEqual(['@nasa'])
    await unfollow(db, userId, { network: 'x', kind: 'profile', key: 'Nasa' })
    expect(await listLibrary(db, userId, 'favorites')).toEqual([])
  })

  test('each user has their own', async () => {
    const other = await createUser(db, 'Otra')
    await follow(db, other.id, profile)
    expect(await listLibrary(db, userId, 'favorites')).toEqual([])
    expect((await listLibrary(db, other.id, 'favorites')).length).toBe(1)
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
