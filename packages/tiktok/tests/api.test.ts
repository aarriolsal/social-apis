import { expect, test } from 'bun:test'
import { tiktokApi } from '../src/api'

test('bad options are 400, impossible ids 404 (answered without asking TikTok)', async () => {
  const status = async (path: string) => (await tiktokApi.routes.request(path)).status
  expect(await status('/search?q=x&type=bad')).toBe(400)
  expect(await status('/explore?category=5')).toBe(400)
  expect(await status('/users/nasa/videos?cursor=abc')).toBe(400)
  expect(await status('/videos/7716174815970856210/comments?cursor=-1')).toBe(400)
  expect(await status('/users/nasa/reposts?cursor=abc')).toBe(400)
  expect(await status('/playlists/abc')).toBe(404)
  expect(await status('/videos/abc')).toBe(404)
  expect(await status('/users/a%20b')).toBe(404)
  expect(await status('/videos/x1/media')).toBe(404)
})
