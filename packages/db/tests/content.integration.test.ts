// Against a real PostgreSQL: set TEST_DATABASE_URL (a database only for tests: it is
// emptied) and DATABASE_PASSWORD_FILE if needed. Skipped without it.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { sql } from 'drizzle-orm'
import { openDatabase, type Database } from '../src/client'
import { contentStats, profileHistory, pruneContent, searchPosts, searchProfiles, storeContent, topHashtags } from '../src/content'
import { follow } from '../src/library'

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
      // Where they were kept from.
      await storeContent(db, { posts: [post('6', 'En tendencia')], source: { kind: 'trend', key: 'place:ES' } })
      expect((await searchPosts(db, { origin: 'trend' })).posts.map((item) => item.id)).toEqual(['6'])
      await db.execute(sql`DELETE FROM posts WHERE external_id IN ('5', '6')`)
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
