import { describe, expect, test } from 'bun:test'
import { xApi } from '../src/api'

describe('xApi', () => {
  // Answered before asking X: no network needed.
  const status = async (path: string) => (await xApi.routes.request(path)).status

  test('its catalog lists every area, in the order of the menu', async () => {
    const catalog = (await (await xApi.routes.request('/')).json()) as { endpoints: { path: string }[] }
    const paths = catalog.endpoints.map((endpoint) => endpoint.path)
    expect(new Set(paths).size).toBe(paths.length)
    const at = (path: string) => paths.indexOf(path)
    expect(at('/users/:username')).toBe(0)
    expect(at('/users/:username')).toBeLessThan(at('/posts/:id'))
    expect(at('/posts/:id')).toBeLessThan(at('/trending'))
    expect(at('/trending')).toBeLessThan(at('/broadcasts/:id'))
  })

  test('an impossible live id is not found', async () => {
    expect(await status('/broadcasts/../x')).toBe(404)
  })
})
