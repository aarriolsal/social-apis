import { describe, expect, test } from 'bun:test'
import { xApi } from '../src/api'
import { POST_ENDPOINTS } from '../src/apiPosts'

describe('post and community endpoints', () => {
  const status = async (path: string) => (await xApi.routes.request(path)).status

  test('are the posts and the communities', () => {
    const paths = POST_ENDPOINTS.map((endpoint) => endpoint.path)
    expect(paths.filter((path) => path.startsWith('/posts/'))).toHaveLength(5)
    expect(paths.filter((path) => path.startsWith('/communities/'))).toHaveLength(3)
  })

  test('an impossible id is not found, without asking X', async () => {
    expect(await status('/posts/abc')).toBe(404)
    expect(await status('/communities/abc')).toBe(404)
    expect(await status('/posts/1/subtitles/not_a_language')).toBe(404)
  })
})
