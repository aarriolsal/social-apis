import { describe, expect, test } from 'bun:test'
import { __CAMEL__Api } from './api'
import { mapUser } from './map'

describe('__NAME__', () => {
  test('a user in the shape of the API', () => {
    expect(
      mapUser({ id: '1', username: 'alguien', display_name: 'Alguien', note: null, avatar: null, followers_count: 3, url: '__URL__/@alguien' }),
    ).toMatchObject({ username: 'alguien', name: 'Alguien', followers: 3 })
  })

  test('an impossible @name is not found, without asking __NAME__', async () => {
    const answer = await __CAMEL__Api.routes.request('/users/no%20vale')
    expect(answer.status).toBe(404)
  })
})
