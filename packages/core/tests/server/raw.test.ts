import { expect, test } from 'bun:test'
import { rawData, rawJson, rawJsonOrNull } from '../../src/server/raw'

test('the JSON a network answers, as it came', async () => {
  const data = await rawJson<{ user?: { name?: string } }>(Response.json({ user: { name: 'NASA' } }))
  expect(data.user?.name).toBe('NASA')
})

test('an answer that is not JSON fails, so the client says so', async () => {
  await expect(rawJson(new Response('<html>'))).rejects.toThrow()
})

test('data already read, as the shape asked; an answer that may not be JSON, null then', async () => {
  expect(rawData<{ n?: number }>({ n: 1 }).n).toBe(1)
  expect(await rawJsonOrNull<{ ok?: boolean }>(Response.json({ ok: true }))).toEqual({ ok: true })
  expect(await rawJsonOrNull(new Response('<html>'))).toBeNull()
})
