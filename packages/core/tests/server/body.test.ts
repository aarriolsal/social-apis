import { expect, test } from 'bun:test'
import { Hono } from 'hono'
import { isBody, readBody, readJson } from '../../src/server/body'

const app = new Hono()
  .post('/json', async (context) => context.json({ got: await readJson(context) }))
  .post('/body', async (context) => context.json({ got: await readBody(context) }))

const send = (path: string, body: string) => app.request(path, { method: 'POST', body, headers: { 'content-type': 'application/json' } })

test('the JSON sent, or null if it is not JSON', async () => {
  expect(await (await send('/json', '[1,2]')).json()).toEqual({ got: [1, 2] })
  expect(await (await send('/json', 'not json')).json()).toEqual({ got: null })
  expect(await (await send('/json', '')).json()).toEqual({ got: null })
})

test('an object as it came; anything else, an empty one', async () => {
  expect(await (await send('/body', '{"enabled":true}')).json()).toEqual({ got: { enabled: true } })
  for (const other of ['[1]', '"text"', '3', 'null', '{oops']) expect(await (await send('/body', other)).json()).toEqual({ got: {} })
})

test('only plain objects are bodies', () => {
  expect(isBody({})).toBe(true)
  for (const other of [null, [], 'x', 1, undefined]) expect(isBody(other)).toBe(false)
})
