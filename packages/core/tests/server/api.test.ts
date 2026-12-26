import { describe, expect, test } from 'bun:test'
import { defineApi, endpoint, param } from '../../src/server/api'
import { createCache, renewable } from '../../src/server/cache'
import { errorResponse, NetworkError } from '../../src/server/errors'

const api = defineApi({
  id: 'demo',
  port: 0,
  endpoints: [
    endpoint({
      path: '/users/:username',
      group: 'Perfiles',
      summary: 'Un perfil',
      params: { username: param.path('Nombre', 'ana', { pattern: /^\w+$/ }) },
      load: async ({ username }) => (username === 'nadie' ? null : { name: username, raw: true }),
      map: (data) => ({ username: data.name }),
      notFound: 'User not found',
    }),
    endpoint({
      path: '/search',
      group: 'Búsqueda',
      summary: 'Buscar',
      params: {
        q: param.query('Texto', 'hola'),
        sort: param.oneOf(['top', 'recent'], 'top', 'Orden'),
        page: param.int(1, 3, 1, 'Página'),
      },
      load: async (values) => values,
      map: (data) => data,
    }),
    endpoint({
      path: '/places',
      group: 'Otros',
      summary: 'Sin raw',
      load: async () => ['ES'],
    }),
  ],
})

const get = async (path: string) => {
  const response = await api.routes.request(path)
  return { status: response.status, body: (await response.json()) as any }
}

describe('defineApi', () => {
  test('serves its catalog, built from the endpoints', async () => {
    const { body } = await get('/')
    expect(body.basePath).toBe('/api/demo')
    expect(body.endpoints.map((item: { path: string; raw: boolean }) => [item.path, item.raw])).toEqual([
      ['/users/:username', true],
      ['/search', true],
      ['/places', false],
    ])
    expect(body.endpoints[1].params.map((item: { name: string }) => item.name)).toEqual(['q', 'sort', 'page'])
  })

  test('maps, gives the raw data with ?raw=1, and 404 for null', async () => {
    expect(await get('/users/@ana')).toEqual({ status: 200, body: { username: 'ana' } })
    expect((await get('/users/ana?raw=1')).body).toEqual({ name: 'ana', raw: true })
    expect(await get('/users/nadie')).toEqual({ status: 404, body: { error: 'User not found' } })
  })

  test('validates parameters', async () => {
    expect((await get('/search?q=hola')).body).toEqual({ q: 'hola', sort: 'top', page: 1 })
    expect((await get('/search')).status).toBe(400)
    expect((await get('/search?q=a&sort=x')).body.error).toBe('Invalid sort: use top, recent')
    expect((await get('/search?q=a&page=9')).status).toBe(400)
    // An impossible id is just not found.
    expect((await get('/users/a-b')).status).toBe(404)
  })

  test('refuses endpoints whose path params are not declared', () => {
    expect(() =>
      defineApi({ id: 'bad', port: 0, endpoints: [endpoint({ path: '/users/:id', group: 'x', summary: 'x', load: async () => 1 })] }),
    ).toThrow()
  })
})

describe('cache helpers', () => {
  test('createCache shares loads, keeps answers and forgets failures', async () => {
    const cache = createCache({ ttlMs: 60_000 })
    let loads = 0
    const load = async () => ++loads
    expect(await Promise.all([cache.get('a', load), cache.get('a', load)])).toEqual([1, 1])
    await cache.get('b', () => Promise.reject(new Error('no'))).catch(() => null)
    await Bun.sleep(0)
    expect(await cache.get('b', load)).toBe(2)
    expect(await cache.get('c', load, { keep: () => false })).toBe(3)
    await Bun.sleep(0)
    expect(await cache.get('c', load)).toBe(4)
  })

  test('renewable keeps one value until renewed', async () => {
    let made = 0
    const token = renewable(async () => ++made, 60_000)
    expect([await token(), await token(), await token(true)]).toEqual([1, 1, 2])
  })
})

test('errorResponse', () => {
  expect(errorResponse(new NetworkError('X', 'slow down', 'rate_limited')).status).toBe(503)
  expect(errorResponse(new NetworkError('TikTok', 'captcha', 'captcha', { retryAfter: 60 })).body).toEqual({
    error: 'captcha',
    message: 'captcha',
    retry_after: 60,
  })
  expect(errorResponse(new NetworkError('X', 'broken')).status).toBe(502)
})
