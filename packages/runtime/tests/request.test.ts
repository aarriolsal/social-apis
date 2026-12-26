import { expect, test } from 'bun:test'
import { currentRequestId, newRequestId, runInRequest, validRequestId } from '../src/request'

test('the id of the request being answered, across awaits, and none outside', async () => {
  expect(currentRequestId()).toBeNull()
  const id = newRequestId()
  await runInRequest(id, async () => {
    await Bun.sleep(1)
    expect(currentRequestId()).toBe(id)
  })
  expect(currentRequestId()).toBeNull()
})

test('only plain ids come in from outside', () => {
  expect(validRequestId('0f8c2c3e-1b2a-4c5d-8e9f-0a1b2c3d4e5f')).toBe('0f8c2c3e-1b2a-4c5d-8e9f-0a1b2c3d4e5f')
  for (const bad of [null, undefined, '', 'short', 'a b c d e f g h', 'x'.repeat(65), 'line\nbreak1'])
    expect(validRequestId(bad)).toBeNull()
})
