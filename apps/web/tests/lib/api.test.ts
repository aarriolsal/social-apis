import { afterEach, expect, spyOn, test } from 'bun:test'
import { withDom } from '../dom'

const load = withDom(() => import('../../src/lib/api'))

let restore = () => {}
afterEach(() => restore())
const answer = (response: Response) => {
  const spy = spyOn(globalThis, 'fetch').mockImplementation(async () => response)
  restore = () => spy.mockRestore()
  return spy
}

test('an answer as it came: status, type, size and the JSON laid out', async () => {
  const { apiRaw } = load()
  answer(Response.json({ id: '1', name: 'NASA' }))
  const got = await apiRaw('/api/x/users/NASA')
  expect(got).toMatchObject({
    url: '/api/x/users/NASA',
    status: 200,
    type: 'application/json',
    text: '{\n  "id": "1",\n  "name": "NASA"\n}',
  })
  expect(got.bytes).toBeGreaterThan(0)
  expect(got.ms).toBeGreaterThanOrEqual(0)
})

test('text that is not JSON as it is; a picture without text; a network failure as status 0', async () => {
  const { apiRaw } = load()
  answer(new Response('<b>hola</b>', { headers: { 'content-type': 'text/html; charset=utf-8' } }))
  expect(await apiRaw('/a')).toMatchObject({ type: 'text/html', text: '<b>hola</b>' })
  answer(new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/png' } }))
  expect(await apiRaw('/b')).toMatchObject({ type: 'image/png', bytes: 3, text: null })
  const spy = spyOn(globalThis, 'fetch').mockImplementation(async () => {
    throw new TypeError('Failed to fetch')
  })
  restore = () => spy.mockRestore()
  expect(await apiRaw('/c')).toMatchObject({ status: 0, bytes: 0, text: 'TypeError: Failed to fetch' })
})

test('asked again each time, never from the cache', async () => {
  const { apiGetFresh } = load()
  const spy = answer(Response.json({ accounts: [] }))
  await apiGetFresh('/api/accounts')
  spy.mockImplementation(async () => Response.json({ accounts: [{ network: 'x' }] }))
  expect(await apiGetFresh<{ accounts: unknown[] }>('/api/accounts')).toEqual({ accounts: [{ network: 'x' }] })
  expect(spy).toHaveBeenCalledTimes(2)
})

test('an error answer fails with what the API says', async () => {
  const { apiGetFresh, ApiError } = load()
  answer(Response.json({ error: 'service_unavailable', message: 'x is not answering' }, { status: 503 }))
  const failed = await apiGetFresh('/api/accounts').catch((error: unknown) => error)
  expect(failed).toBeInstanceOf(ApiError)
  expect((failed as InstanceType<typeof ApiError>).status).toBe(503)
})
