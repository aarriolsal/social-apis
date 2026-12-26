import { describe, expect, test } from 'bun:test'
import { xApi } from '../src/api'
import { TREND_ENDPOINTS } from '../src/apiTrends'

describe('trend endpoints', () => {
  const status = async (path: string) => (await xApi.routes.request(path)).status

  test('are the trends', () => {
    expect(TREND_ENDPOINTS.map((endpoint) => endpoint.path).sort()).toEqual([
      '/trending',
      '/trending/categories',
      '/trending/places',
      '/trends',
    ])
  })

  test('check their parameters', async () => {
    expect(await status('/trending?period=hour')).toBe(400)
    expect(await status('/trending?place=ZZ')).toBe(400)
    expect(await status('/trending?category=g1925949452197478400&topic=futbol')).toBe(400)
    expect(await status('/trending?cursor=abc')).toBe(400)
  })

  test('list the places without asking X', async () => {
    const places = (await (await xApi.routes.request('/trending/places')).json()) as { places: unknown[] }
    expect(places.places.length).toBe(68)
  })
})
