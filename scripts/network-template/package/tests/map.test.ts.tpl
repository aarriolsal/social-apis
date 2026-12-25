import { expect, test } from 'bun:test'
import { mapUser } from '../src/map'

test('a user in the shape of the API', () => {
  expect(
    mapUser({ id: '1', username: 'alguien', display_name: 'Alguien', note: null, avatar: null, followers_count: 3, url: '__URL__/@alguien' }),
  ).toMatchObject({ username: 'alguien', name: 'Alguien', followers: 3 })
})
