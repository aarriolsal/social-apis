import { expect, test } from 'bun:test'
import { storeContent } from '../src/content'
import { profileHistory, searchProfiles } from '../src/contentProfiles'
import { contentSuite, post } from './contentFixture'

contentSuite('searching the kept profiles', (db) => {
  test('finds profiles by similar names, with their figures over time', async () => {
    await storeContent(db(), {
      profiles: [{ network: 'x', username: 'NASA', name: 'NASA', followers: 100 }],
      posts: [
        post('1', 'Lanzamiento'),
        post('2', 'Foto de Marte'),
        post('4', 'Luna'),
        post('3', 'Marte', { network: 'threads', path: '/threads/post/3' }),
      ],
    })
    expect((await searchProfiles(db(), 'nasa', { network: 'x' })).profiles.map((item) => item.username)).toEqual(['NASA'])
    // The Threads post made its author there too.
    expect((await searchProfiles(db(), 'nasa')).profiles.map((item) => item.network).sort()).toEqual(['threads', 'x'])
    await storeContent(db(), { profiles: [{ network: 'x', username: 'nasa', followers: 200 }] })
    const history = await profileHistory(db(), 'x', 'nasa')
    // One snapshot per hour: the second one waits.
    expect(history?.snapshots.map((item) => item.followers)).toEqual([100])
    expect(history?.profile.followers).toBe(200)
    expect(history?.posts.length).toBe(3)
    expect(await profileHistory(db(), 'x', 'nadie')).toBeNull()
  })
})
