import { describe, expect, test } from 'bun:test'
import { threadsApi } from '../src/api'

describe('threadsApi', () => {
  // Answered before asking Threads: no network needed.
  const status = async (path: string) => (await threadsApi.routes.request(path)).status

  test('checks its parameters', async () => {
    expect(await status('/search')).toBe(400)
    expect(await status('/search?q=hola&sort=bad')).toBe(400)
    expect(await status('/tags/otan?sort=bad')).toBe(400)
  })

  test('an impossible @name or post code is not found', async () => {
    expect(await status('/users/no%20valid')).toBe(404)
    expect(await status('/posts/no$valid')).toBe(404)
  })

  test('its catalog lists every endpoint', async () => {
    const catalog = (await (await threadsApi.routes.request('/')).json()) as { endpoints: { path: string }[] }
    expect(catalog.endpoints.map((item) => item.path)).toContain('/users/:username/threads')
  })
})
