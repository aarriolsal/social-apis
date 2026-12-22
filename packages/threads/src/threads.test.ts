import { describe, expect, test } from 'bun:test'
import { threadsApi } from './api'
import { toPostId } from './fetch'
import { mapSearchTags, mapUserProfile } from './map'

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

test('toPostId reads post codes and ids', () => {
  expect(toPostId('1234')).toBe('1234')
  expect(toPostId('B')).toBe('1')
  expect(toPostId('no/valid')).toBeNull()
})

test('mappers tolerate empty answers', () => {
  expect(mapUserProfile({ data: { user: null } } as never)).toBeNull()
  expect(mapSearchTags({ query: 'x', response: { data: null } as never }).tags).toEqual([])
})
