import { expect, test } from 'bun:test'
import { sql } from 'drizzle-orm'
import { storeContent } from '../src/content'
import { addSchedule } from '../src/jobs'
import { follow } from '../src/library'
import { statsOverview } from '../src/stats'
import { contentSuite, post, USER_ID } from './contentFixture'

// Created today and yesterday (the period is counted back from now).
const today = new Date().toISOString()
const yesterday = new Date(Date.now() - 24 * 3600_000).toISOString()

contentSuite('the statistics', (db) => {
  test('what the archive gathered in the period, by day, network, hashtag and hour', async () => {
    await storeContent(db(), {
      profiles: [{ network: 'x', username: 'NASA', name: 'NASA' }],
      posts: [
        post('1', 'Hoy #Luna llena', { createdAt: today, views: 100 }),
        post('2', 'Otra vez #Luna', { createdAt: yesterday, views: 50 }),
        post('3', 'En Threads', { network: 'threads', path: '/threads/post/3', author: { username: 'otra' }, createdAt: today }),
      ],
      source: { kind: 'search', key: 'luna' },
    })
    const stats = await statsOverview(db(), USER_ID, { days: 7, timeZone: 'Europe/Madrid' })
    expect(stats.days).toHaveLength(7)
    // The profile given and the authors of the posts (NASA, otra).
    expect(stats.totals).toMatchObject({ posts: 3, new_posts: 3, profiles: 2, hashtags: 1, deleted: 0 })
    expect(stats.daily.reduce((sum, row) => sum + row.posts, 0)).toBe(3)
    expect(stats.origins).toEqual([{ kind: 'search', posts: 3 }])
    expect(stats.hashtags).toEqual([{ tag: 'luna', posts: 2 }])
    expect(stats.hours.reduce((sum, row) => sum + row.posts, 0)).toBe(3)
    expect(stats.engagement.map((row) => [row.network, row.posts])).toEqual([
      ['threads', 1],
      ['x', 2],
    ])
    // Narrowed to a network: only its posts.
    const onX = await statsOverview(db(), USER_ID, { days: 7, network: 'x', timeZone: 'Europe/Madrid' })
    expect(onX.totals.posts).toBe(2)
  })

  test('a topic being collected: its posts by day', async () => {
    await addSchedule(db(), { network: 'x', kind: 'search', key: 'q=luna', name: 'luna', params: { q: 'luna' }, intervalMinutes: 60 })
    const { topics } = await statsOverview(db(), USER_ID, { days: 7, timeZone: 'Europe/Madrid' })
    expect(topics.map((topic) => topic.query)).toEqual(['luna'])
    expect(topics[0].days.reduce((sum, day) => sum + day.posts, 0)).toBe(2)
  })

  test('what the user follows grew, and the posts that gained most views', async () => {
    await follow(db(), USER_ID, { network: 'x', kind: 'profile', key: 'nasa', label: '@nasa', path: '/x/@nasa' })
    await db().execute(sql`
      INSERT INTO metric_snapshots (profile_id, followers, at)
      SELECT id, f.followers, now() - f.ago::interval FROM profiles, (VALUES (1000, '1 day'), (1200, '0 days')) AS f(followers, ago)
      WHERE username = 'NASA'`)
    await db().execute(sql`
      INSERT INTO metric_snapshots (post_id, views, at) SELECT id, 400, now() FROM posts WHERE external_id = '1'`)
    const stats = await statsOverview(db(), USER_ID, { days: 7, timeZone: 'Europe/Madrid' })
    expect(stats.followers).toHaveLength(1)
    expect(stats.followers[0]).toMatchObject({ network: 'x', username: 'NASA' })
    expect(stats.followers[0].points.map((point) => point.followers)).toEqual([1000, 1200])
    expect(stats.growing.map((row) => [row.id, row.gained, row.views])).toEqual([['1', 300, 400]])
    // Someone else follows nothing.
    expect((await statsOverview(db(), 'ffffffff-ffff-4fff-8fff-ffffffffffff', { days: 7, timeZone: 'Europe/Madrid' })).followers).toEqual(
      [],
    )
  })
})
