import { describe, expect, test } from 'bun:test'
import { instagramApi } from '../src/api'

describe('instagramApi', () => {
  test('an impossible @name, code or place is not found, without asking Instagram', async () => {
    const status = async (path: string) => (await instagramApi.routes.request(path)).status
    expect(await status('/users/no%20valid')).toBe(404)
    expect(await status('/posts/ab')).toBe(404)
    expect(await status('/locations/abc')).toBe(404)
    expect(await status('/search/users')).toBe(400)
  })
})
