import { describe, expect, test } from 'bun:test'
import { xApi } from '../src/api'
import { PROFILE_ENDPOINTS } from '../src/apiProfiles'

describe('profile and search endpoints', () => {
  const status = async (path: string) => (await xApi.routes.request(path)).status

  test('are the profiles and the search', () => {
    expect(PROFILE_ENDPOINTS.map((endpoint) => endpoint.path)).toContain('/users/:username')
    expect(PROFILE_ENDPOINTS.map((endpoint) => endpoint.path)).toContain('/search')
  })

  test('check their parameters before asking X', async () => {
    expect(await status('/users/no-valid-name')).toBe(404)
    expect(await status('/search')).toBe(400)
  })
})
