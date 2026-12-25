import { describe, expect, test } from 'bun:test'
import { xApi } from '../src/api'

describe('xApi', () => {
  // Answered before asking X: no network needed.
  const status = async (path: string) => (await xApi.routes.request(path)).status

  test('checks its parameters', async () => {
    expect(await status('/trending?period=hour')).toBe(400)
    expect(await status('/trending?place=ZZ')).toBe(400)
    expect(await status('/trending?category=g1925949452197478400&topic=futbol')).toBe(400)
    expect(await status('/trending?cursor=abc')).toBe(400)
    expect(await status('/search')).toBe(400)
  })

  test('an impossible id or @name is not found', async () => {
    expect(await status('/users/no-valid-name')).toBe(404)
    expect(await status('/posts/abc')).toBe(404)
  })

  test('lists the places without asking X', async () => {
    const places = (await (await xApi.routes.request('/trending/places')).json()) as { places: unknown[] }
    expect(places.places.length).toBe(68)
  })
})
