// Against a real PostgreSQL: set TEST_DATABASE_URL (a database only for tests: it is
// emptied) and DATABASE_PASSWORD_FILE if needed. Skipped without it.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { sql } from 'drizzle-orm'
import { openDatabase, type Database } from './client'
import {
  contentStats,
  followedPosts,
  profileHistory,
  pruneContent,
  searchPosts,
  searchProfiles,
  storeContent,
  topHashtags,
} from './content'
import { addTarget, claimDue, finishTarget, indexSize, listTargets, syncFollowTargets, telegramCandidates } from './jobs'
import { clearHistory, follow, HISTORY_LIMIT, importLibrary, listLibrary, recordVisit, removeVisit, unfollow } from './library'
import { createUser, defaultUser } from './users'

const url = process.env.TEST_DATABASE_URL

describe.skipIf(!url)('database', () => {
  let db: Database
  let close: () => Promise<void>
  let userId: string

  beforeAll(async () => {
    ;({ db, close } = await openDatabase(url))
    await db.execute(sql`TRUNCATE users, profiles, posts, hashtags, crawl_targets CASCADE`)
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

  describe('content', () => {
    const post = (id: string, text: string, extra: Record<string, unknown> = {}) => ({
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

    test('keeps posts once, with the longest text, their hashtags and their author', async () => {
      await storeContent(db, {
        profiles: [{ network: 'x', username: 'NASA', name: 'NASA', followers: 100 }],
        posts: [
          post('1', 'Lanzamiento de #Artemis con @esa…'),
          post('2', 'Foto de Marte', { media: [{ type: 'photo', url: 'https://img/m.jpg' }] }),
        ],
      })
      await storeContent(db, { posts: [post('1', 'Lanzamiento de #Artemis con @esa, en directo: https://nasa.gov/live')] })
      const all = await searchPosts(db, {})
      expect(all.total).toBe(2)
      expect(all.posts[1].text).toBe('Lanzamiento de #Artemis con @esa, en directo: https://nasa.gov/live')
      expect(all.posts[1].author?.avatar_url).toBe('https://img/nasa.jpg')
    })

    test('searches words without accents, phrases, exclusions, filters and hashtags', async () => {
      await storeContent(db, { posts: [post('3', 'Misión a Marte cancelada', { network: 'threads', path: '/threads/post/3' })] })
      expect((await searchPosts(db, { query: 'mision' })).total).toBe(1)
      expect((await searchPosts(db, { query: 'marte' })).total).toBe(2)
      expect((await searchPosts(db, { query: 'marte -cancelada' })).total).toBe(1)
      expect((await searchPosts(db, { query: '"foto de marte"' })).total).toBe(1)
      expect((await searchPosts(db, { query: 'marte', network: 'threads' })).total).toBe(1)
      expect((await searchPosts(db, { query: 'marte', withMedia: true })).posts.map((item) => item.id)).toEqual(['2'])
      expect((await searchPosts(db, { query: '#artemis' })).posts.map((item) => item.id)).toEqual(['1'])
      expect((await searchPosts(db, { from: '2026-12-12' })).total).toBe(2)
      expect((await topHashtags(db)).hashtags[0]).toMatchObject({ tag: 'artemis', posts: 1 })
      // Hashtags given apart from the text count too.
      await storeContent(db, { posts: [post('4', 'Sin etiqueta en el texto', { hashtags: ['#Luna'] })] })
      expect((await searchPosts(db, { query: '#luna' })).posts.map((item) => item.id)).toEqual(['4'])
      // Several hashtags: any of them, or all of them.
      await storeContent(db, { posts: [post('5', 'Las dos: #Luna y #Artemis')] })
      const ids = async (mode: 'any' | 'all') =>
        (await searchPosts(db, { hashtag: ['luna', '#Artemis'], hashtagMode: mode })).posts.map((item) => item.id).sort()
      expect(await ids('any')).toEqual(['1', '4', '5'])
      expect(await ids('all')).toEqual(['5'])
      await db.execute(sql`DELETE FROM posts WHERE external_id = '5'`)
    })

    test('finds profiles by similar names, with their figures over time', async () => {
      expect((await searchProfiles(db, 'nasa', { network: 'x' })).profiles.map((item) => item.username)).toEqual(['NASA'])
      // The Threads post made its author there too.
      expect((await searchProfiles(db, 'nasa')).profiles.map((item) => item.network).sort()).toEqual(['threads', 'x'])
      await storeContent(db, { profiles: [{ network: 'x', username: 'nasa', followers: 200 }] })
      const history = await profileHistory(db, 'x', 'nasa')
      // One snapshot per hour: the second one waits.
      expect(history?.snapshots.map((item) => item.followers)).toEqual([100])
      expect(history?.profile.followers).toBe(200)
      expect(history?.posts.length).toBe(3)
      expect((await contentStats(db)).posts).toBe(4)
    })

    test('pruning keeps what followed profiles posted', async () => {
      await db.execute(sql`UPDATE posts SET last_seen = now() - interval '400 days'`)
      await follow(db, userId, { network: 'x', kind: 'profile', key: 'nasa', label: '@nasa', path: '/x/@nasa' })
      expect((await pruneContent(db, 365)).posts).toBe(1)
      expect((await searchPosts(db, {})).posts.map((item) => item.network)).toEqual(['x', 'x', 'x'])
    })
  })

  describe('background jobs', () => {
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
      expect((await telegramCandidates(db, 'durov', 10)).map((row) => [row.username, row.times])).toEqual([
        ['contest', 2],
        ['TelegramTips', 1],
        ['telegram', 1],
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
