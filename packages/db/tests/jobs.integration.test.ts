// Against a real PostgreSQL: set TEST_DATABASE_URL (a database only for tests: it is
// emptied) and DATABASE_PASSWORD_FILE if needed. Skipped without it.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { sql } from 'drizzle-orm'
import { openDatabase, type Database } from '../src/client'
import { followedPosts, storeContent } from '../src/content'
import {
  addSchedule,
  addTarget,
  claimDue,
  finishTarget,
  indexCandidates,
  indexSize,
  listRuns,
  listTargets,
  readSettings,
  recordRun,
  removeTargetById,
  runTargetNow,
  saveSettings,
  syncFollowTargets,
  updateTarget,
} from '../src/jobs'
import { follow, unfollow } from '../src/library'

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

  describe('background jobs', () => {
    // What these start from: someone following a profile, and three of its posts kept.
    beforeAll(async () => {
      await follow(db, userId, profile)
      const post = (id: string) => ({
        network: 'x',
        externalId: id,
        author: { username: 'NASA', name: 'NASA' },
        text: `Post ${id}`,
        createdAt: `2026-12-${String(10 + Number(id)).padStart(2, '0')}T10:00:00Z`,
        path: `/x/status/${id}`,
        media: [],
      })
      await storeContent(db, { posts: ['1', '2', '4'].map(post) })
    })

    test('what users follow becomes jobs, and stops being one when unfollowed', async () => {
      await follow(db, userId, { network: 'threads', kind: 'tag', key: 'otan', label: '#otan', path: '/threads/tag/otan' })
      await follow(db, userId, { network: 'threads', kind: 'post', key: 'abc', label: 'x', path: '/threads/post/abc' })
      await syncFollowTargets(db, { threads: ['profile', 'tag'], x: ['profile'] }, 120)
      expect(
        (await listTargets(db, { sources: ['follow'] })).map((target) => `${target.network}:${target.kind}:${target.key}`).sort(),
      ).toEqual(['threads:tag:otan', 'x:profile:NASA'])
      await unfollow(db, userId, { network: 'threads', kind: 'tag', key: 'otan' })
      await syncFollowTargets(db, { threads: ['profile', 'tag'], x: ['profile'] }, 120)
      expect((await listTargets(db, { sources: ['follow'] })).map((target) => target.key)).toEqual(['NASA'])
    })

    test('two workers never take the same job; failures wait longer', async () => {
      await addTarget(db, { network: 'telegram', kind: 'profile', key: 'durov', source: 'seed', intervalMinutes: 60 })
      const [first, second] = await Promise.all([claimDue(db, 5, ['telegram', 'x']), claimDue(db, 5, ['telegram', 'x'])])
      const taken = [...first, ...second].map((target) => target.key).sort()
      expect(taken).toEqual(['NASA', 'durov'])
      expect(await claimDue(db, 5, ['telegram', 'x'])).toEqual([])
      const durov = [...first, ...second].find((target) => target.key === 'durov')!
      await finishTarget(db, durov.id, { ok: false, error: 'boom' })
      await finishTarget(db, durov.id, { ok: false, error: 'boom' })
      const [after] = await listTargets(db, { network: 'telegram' })
      expect(after.fails).toBe(2)
      // 60 min × 2² after the second failure.
      expect(Math.round((new Date(after.next_run).getTime() - Date.now()) / 60_000)).toBe(240)
      await finishTarget(db, durov.id, { ok: true, cursor: { before: 10, pages: 1 }, size: 9_000_000 })
      expect((await listTargets(db, { network: 'telegram' }))[0]).toMatchObject({
        fails: 0,
        last_error: null,
        cursor: { before: 10, pages: 1 },
        size: 9_000_000,
      })
      expect(await indexSize(db, 'telegram')).toBe(1)
    })

    test('collections set up by hand: apart from what is followed, paused, run now and their runs', async () => {
      // The same as a followed profile, but its own job.
      const nasa = await addSchedule(db, {
        network: 'x',
        kind: 'profile',
        key: 'nasa',
        name: '@nasa',
        params: { key: 'nasa' },
        intervalMinutes: 60,
      })
      const trends = await addSchedule(db, {
        network: 'x',
        kind: 'trending',
        key: 'place=ES&lang=es&period=day',
        name: 'España · Hoy',
        params: { place: 'ES', lang: 'es', period: 'day' },
        intervalMinutes: 180,
      })
      // Twice is the same one.
      expect(
        (
          await addSchedule(db, {
            ...trends,
            kind: 'trending',
            key: trends.key,
            name: 'España',
            params: trends.params,
            intervalMinutes: 360,
          })
        ).id,
      ).toBe(trends.id)
      const keys = (await listTargets(db, { network: 'x' })).map((target) => `${target.source}:${target.kind}:${target.key}`).sort()
      expect(keys).toEqual(['follow:profile:NASA', 'schedule:profile:nasa', 'schedule:trending:place=ES&lang=es&period=day'])

      expect((await updateTarget(db, trends.id, { state: 'paused', intervalMinutes: 720 }))?.state).toBe('paused')
      expect((await claimDue(db, 10, ['x'])).map((target) => target.id)).not.toContain(trends.id)
      // Running it now resumes it.
      expect((await runTargetNow(db, trends.id))?.state).toBe('active')
      const [taken] = (await claimDue(db, 10, ['x'])).filter((target) => target.id === trends.id)
      expect(taken.params).toEqual({ place: 'ES', lang: 'es', period: 'day' })

      await recordRun(db, { target: taken, startedAt: new Date(Date.now() - 1500), ok: true, posts: 25 })
      await recordRun(db, { target: taken, startedAt: new Date(), ok: false, posts: 0, error: 'HTTP 503' })
      expect((await listRuns(db, { target: trends.id })).runs.map((run) => [run.ok, run.posts, run.name])).toEqual([
        [false, 0, 'España'],
        [true, 25, 'España'],
      ])
      expect((await listRuns(db, { failed: true })).total).toBe(1)
      // The runs stay when the collection goes.
      await removeTargetById(db, trends.id)
      await removeTargetById(db, nasa.id)
      expect((await listRuns(db, {})).runs[0].target_id).toBeNull()

      await saveSettings(db, { paused: true, followMinutes: 90 })
      await saveSettings(db, { followMinutes: 60 })
      expect(await readSettings(db)).toEqual({ paused: true, followMinutes: 60 })
    })

    test('channels mentioned or linked in kept Telegram posts are candidates', async () => {
      await storeContent(db, {
        posts: [
          {
            network: 'telegram',
            externalId: 'durov/1',
            author: { username: 'durov' },
            text: 'Mirad @TelegramTips y https://t.me/s/contest/12, y otra vez https://t.me/contest',
            path: '/telegram/@durov/1',
            mentions: ['telegram'],
          },
        ],
      })
      const telegram = {
        network: 'telegram',
        kind: 'profile',
        key: '^[A-Za-z][A-Za-z0-9_]{3,31}$',
        links: {
          domains: ['t.me', 'telegram.me'],
          pattern: '^https?://(?:t|telegram)\\.me/(?:s/)?([A-Za-z][A-Za-z0-9_]{3,31})(?:[/?#]|$)',
        },
      }
      expect((await indexCandidates(db, { ...telegram, author: 'durov', limit: 10 })).map((row) => [row.username, row.times])).toEqual([
        ['contest', 2],
        // Ties in alphabetical order (always the same, however the rows are stored).
        ['telegram', 1],
        ['TelegramTips', 1],
      ])
    })

    test('«Para ti» from the database: by author, hashtag and where posts were kept from', async () => {
      await follow(db, userId, { network: 'instagram', kind: 'place', key: '123', label: 'Madrid', path: '/instagram/locations/123' })
      await follow(db, userId, { network: 'threads', kind: 'tag', key: 'luna', label: '#luna', path: '/threads/tag/luna' })
      await storeContent(db, {
        source: { kind: 'place', key: '123' },
        posts: [
          { network: 'instagram', externalId: 'ig1', text: 'Atardecer', path: '/instagram/p/ig1', createdAt: '2026-12-20T10:00:00Z' },
        ],
      })
      await storeContent(db, {
        posts: [
          { network: 'threads', externalId: 't1', text: 'Hoy #Luna llena', path: '/threads/post/t1', createdAt: '2026-12-21T10:00:00Z' },
        ],
      })
      const feed = await followedPosts(db, userId)
      expect(feed.posts.map((post) => [post.id, post.items])).toEqual([
        ['t1', ['threads:tag:luna']],
        ['ig1', ['instagram:place:123']],
        ['4', ['x:profile:NASA']],
        ['2', ['x:profile:NASA']],
        ['1', ['x:profile:NASA']],
      ])
    })
  })
})
