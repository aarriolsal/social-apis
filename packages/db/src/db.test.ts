// Against a real PostgreSQL: set TEST_DATABASE_URL (a database only for tests: it is
// emptied) and DATABASE_PASSWORD_FILE if needed. Skipped without it.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { sql } from 'drizzle-orm'
import { openDatabase, type Database } from './client'
import { contentStats, profileHistory, pruneContent, searchPosts, searchProfiles, storeContent, topHashtags } from './content'
import { clearHistory, follow, HISTORY_LIMIT, importLibrary, listLibrary, recordVisit, removeVisit, unfollow } from './library'
import { createUser, defaultUser } from './users'

const url = process.env.TEST_DATABASE_URL

describe.skipIf(!url)('database', () => {
  let db: Database
  let close: () => Promise<void>
  let userId: string

  beforeAll(async () => {
    ;({ db, close } = await openDatabase(url))
    await db.execute(sql`TRUNCATE users, profiles, posts, hashtags CASCADE`)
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
})
