import { expect, test } from 'bun:test'
import { rawJson } from '../../src/server/raw'

test('the JSON a network answers, as it came', async () => {
  const data = await rawJson<{ user?: { name?: string } }>(Response.json({ user: { name: 'NASA' } }))
  expect(data.user?.name).toBe('NASA')
})

test('an answer that is not JSON fails, so the client says so', async () => {
  await expect(rawJson(new Response('<html>'))).rejects.toThrow()
})
