import { describe, expect, test } from 'bun:test'
import { telegramApi } from '../src/api'

describe('telegramApi', () => {
  // Answered before asking Telegram: no network needed.
  const status = async (path: string) => (await telegramApi.routes.request(path)).status

  test('checks its parameters', async () => {
    expect(await status('/channels/durov/posts?before=1&after=2')).toBe(400)
    expect(await status('/channels/durov/search')).toBe(400)
    expect(await status('/channels/durov/posts/1/comments?limit=500')).toBe(400)
    expect(await status('/search/users')).toBe(400)
  })

  test('an impossible @name or post number is not found', async () => {
    expect(await status('/users/a-b')).toBe(404)
    expect(await status('/channels/durov/posts/abc')).toBe(404)
  })
})
