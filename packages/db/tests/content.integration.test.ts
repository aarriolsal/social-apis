import { expect, test } from 'bun:test'
import { sql } from 'drizzle-orm'
import { pruneContent, storeContent } from '../src/content'
import { searchPosts } from '../src/contentSearch'
import { follow } from '../src/library'
import { contentSuite, post, USER_ID } from './contentFixture'

contentSuite('storing and pruning the kept content', (db) => {
  test('keeps posts once, with the longest text, their hashtags and their author', async () => {
    await storeContent(db(), {
      profiles: [{ network: 'x', username: 'NASA', name: 'NASA', followers: 100 }],
      posts: [
        post('1', 'Lanzamiento de #Artemis con @esa…'),
        post('2', 'Foto de Marte', { media: [{ type: 'photo', url: 'https://img/m.jpg' }] }),
      ],
    })
    await storeContent(db(), { posts: [post('1', 'Lanzamiento de #Artemis con @esa, en directo: https://nasa.gov/live')] })
    const all = await searchPosts(db(), {})
    expect(all.total).toBe(2)
    expect(all.posts[1].text).toBe('Lanzamiento de #Artemis con @esa, en directo: https://nasa.gov/live')
    expect(all.posts[1].author?.avatar_url).toBe('https://img/nasa.jpg')
  })

  test('pruning keeps what followed profiles posted', async () => {
    await storeContent(db(), { posts: [post('3', 'Misión a Marte cancelada', { network: 'threads', path: '/threads/post/3' })] })
    await db().execute(sql`UPDATE posts SET last_seen = now() - interval '400 days'`)
    await follow(db(), USER_ID, { network: 'x', kind: 'profile', key: 'nasa', label: '@nasa', path: '/x/@nasa' })
    expect((await pruneContent(db(), 365)).posts).toBe(1)
    expect((await searchPosts(db(), {})).posts.map((item) => item.network)).toEqual(['x', 'x'])
  })
})
