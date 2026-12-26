import { expect, test } from 'bun:test'
import { sql } from 'drizzle-orm'
import { storeContent } from '../src/content'
import { followedPosts, unreadFollows } from '../src/contentFollows'
import { follow } from '../src/library'
import { contentSuite, post, USER_ID } from './contentFixture'

contentSuite('«Para ti» from the kept content', (db) => {
  test('the posts of what is followed, by author or hashtag, newest first, each saying why', async () => {
    await follow(db(), USER_ID, { network: 'x', kind: 'profile', key: 'nasa', label: '@nasa', path: '/x/@nasa' })
    await follow(db(), USER_ID, { network: 'threads', kind: 'tag', key: 'Luna', label: '#Luna', path: '/threads/tag/Luna' })
    await storeContent(db(), {
      posts: [
        post('1', 'Lanzamiento'),
        post('2', 'Foto de Marte'),
        post('3', 'Hoy #Luna llena', { network: 'threads', author: { username: 'otra' }, path: '/threads/post/3' }),
        post('4', 'De otra cuenta', { author: { username: 'esa' } }),
      ],
    })
    const feed = await followedPosts(db(), USER_ID)
    expect(feed.posts.map((item) => [item.id, item.items])).toEqual([
      ['3', ['threads:tag:Luna']],
      ['2', ['x:profile:nasa']],
      ['1', ['x:profile:nasa']],
    ])
    expect((await followedPosts(db(), USER_ID, { limit: 1 })).posts).toHaveLength(1)
    expect((await followedPosts(db(), 'ffffffff-ffff-4fff-8fff-ffffffffffff')).posts).toEqual([])
  })

  test('what is new: published after the item was last seen; nothing new, left out', async () => {
    await db().execute(sql`UPDATE follows SET seen_at = '2026-12-11T12:00:00Z' WHERE kind = 'profile'`)
    await db().execute(sql`UPDATE follows SET seen_at = '2026-12-31T00:00:00Z' WHERE kind = 'tag'`)
    expect(await unreadFollows(db(), USER_ID)).toEqual({
      total: 1,
      items: [{ network: 'x', kind: 'profile', key: 'nasa', posts: 1, seen_at: '2026-12-11T12:00:00.000Z' }],
    })
  })
})
