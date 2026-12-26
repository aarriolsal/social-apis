import { beforeAll, expect, test } from 'bun:test'
import { sql } from 'drizzle-orm'
import { storeContent } from '../src/content'
import { contentStats, searchPosts, topHashtags } from '../src/contentSearch'
import { contentSuite, post } from './contentFixture'

contentSuite('searching the kept posts', (db) => {
  beforeAll(async () => {
    await storeContent(db(), {
      posts: [
        post('1', 'Lanzamiento de #Artemis con @esa, en directo: https://nasa.gov/live'),
        post('2', 'Foto de Marte', { media: [{ type: 'photo', url: 'https://img/m.jpg' }] }),
        post('3', 'Misión a Marte cancelada', { network: 'threads', path: '/threads/post/3' }),
      ],
    })
  })

  test('searches words without accents, phrases, exclusions, filters and hashtags', async () => {
    expect((await searchPosts(db(), { query: 'mision' })).total).toBe(1)
    expect((await searchPosts(db(), { query: 'marte' })).total).toBe(2)
    expect((await searchPosts(db(), { query: 'marte -cancelada' })).total).toBe(1)
    expect((await searchPosts(db(), { query: '"foto de marte"' })).total).toBe(1)
    expect((await searchPosts(db(), { query: 'marte', network: 'threads' })).total).toBe(1)
    expect((await searchPosts(db(), { query: 'marte', withMedia: true })).posts.map((item) => item.id)).toEqual(['2'])
    expect((await searchPosts(db(), { query: '#artemis' })).posts.map((item) => item.id)).toEqual(['1'])
    expect((await searchPosts(db(), { from: '2026-12-12' })).total).toBe(2)
    expect((await topHashtags(db())).hashtags[0]).toMatchObject({ tag: 'artemis', posts: 1 })
  })

  test('hashtags given apart from the text, several of them, and where posts were kept from', async () => {
    await storeContent(db(), { posts: [post('4', 'Sin etiqueta en el texto', { hashtags: ['#Luna'] })] })
    expect((await searchPosts(db(), { query: '#luna' })).posts.map((item) => item.id)).toEqual(['4'])
    // Several hashtags: any of them, or all of them.
    await storeContent(db(), { posts: [post('5', 'Las dos: #Luna y #Artemis')] })
    const ids = async (mode: 'any' | 'all') =>
      (await searchPosts(db(), { hashtag: ['luna', '#Artemis'], hashtagMode: mode })).posts.map((item) => item.id).sort()
    expect(await ids('any')).toEqual(['1', '4', '5'])
    expect(await ids('all')).toEqual(['5'])
    await storeContent(db(), { posts: [post('6', 'En tendencia')], source: { kind: 'trend', key: 'place:ES' } })
    expect((await searchPosts(db(), { origin: 'trend' })).posts.map((item) => item.id)).toEqual(['6'])
    await db().execute(sql`DELETE FROM posts WHERE external_id IN ('5', '6')`)
    expect((await contentStats(db())).posts).toBe(4)
  })
})
