import { afterAll, describe, expect, test } from 'bun:test'
import { Hono } from 'hono'
import { currentRequestId, runInRequest } from '@social-apis/runtime'
import type { TokenVerifier } from '@social-apis/service-kit'
import { createServer, forward, serveService, type ServiceAuth } from '../../src/server/service'
import { requestUser, runAsUser } from '../../src/server/user'

const USER = '0b8e3a52-3f1e-4c55-9d43-8f8d5d1b2c3a'

// A network with one route that says whose request it is.
const api = { id: 'x', port: 0, routes: new Hono().get('/whoami', (context) => context.json({ user: requestUser() })) }

const verifier = (good: Record<string, string | null>): TokenVerifier => ({
  check: async (token) =>
    token && token in good ? { ok: true, claims: { sub: good[token], azp: 'gateway', jti: 'j' } } : { ok: false, reason: 'nope' },
  ready: () => true,
})

const serve = (auth?: ServiceAuth) => {
  const app = createServer({ apis: [api as never], auth })
  app.get('/api/health', (context) => context.json({ ok: true }))
  return app
}

describe('a network’s own service', () => {
  const app = serve({ kind: 'tokens', verifier: verifier({ good: USER, app: null }) })

  test('runs a request with a valid token as the token’s user', async () => {
    const answer = await app.request('/api/x/whoami', { headers: { authorization: 'Bearer good' } })
    expect(answer.status).toBe(200)
    expect(await answer.json()).toEqual({ user: USER })
  })

  test('or as nobody in particular', async () => {
    expect(await (await app.request('/api/x/whoami', { headers: { authorization: 'Bearer app' } })).json()).toEqual({ user: null })
  })

  test('refuses one without a token, with a bad one, or with the old user header', async () => {
    const cases: Record<string, string>[] = [
      {},
      { authorization: 'Bearer bad' },
      { authorization: 'good' },
      { authorization: 'Basic Z29vZA==' },
      { 'x-social-apis-user': USER },
    ]
    for (const headers of cases) {
      const answer = await app.request('/api/x/whoami', { headers })
      expect(answer.status).toBe(401)
      expect(answer.headers.get('www-authenticate')).toContain('invalid_token')
      expect(await answer.json()).toMatchObject({ error: 'invalid_token' })
    }
  })

  test('its health needs no token (the gateway’s and Docker’s checks)', async () => {
    expect((await app.request('/api/health')).status).toBe(200)
  })

  test('with no way to check tokens, refuses everything', async () => {
    expect((await serve().request('/api/x/whoami', { headers: { authorization: 'Bearer good' } })).status).toBe(503)
    expect((await serve({ kind: 'refuse', why: 'no bus' }).request('/api/x/whoami')).status).toBe(503)
  })

  test('without checks (development), nobody in particular, whatever is sent', async () => {
    const answer = await serve({ kind: 'none' }).request('/api/x/whoami', { headers: { 'x-social-apis-user': USER } })
    expect(await answer.json()).toEqual({ user: null })
  })
})

describe('one of the app’s own services', () => {
  const routes = new Hono().get('/', (context) => context.json({ user: requestUser() }))
  const { app, port } = serveService({
    name: 'notas',
    routes,
    port: 3201,
    auth: { kind: 'tokens', verifier: verifier({ good: USER }) },
  })

  test('its routes at /api/<name>, as the token’s user; nothing without a valid token', async () => {
    expect(port).toBe(3201)
    const answer = await app.request('/api/notas', { headers: { authorization: 'Bearer good' } })
    expect(await answer.json()).toEqual({ user: USER })
    expect((await app.request('/api/notas')).status).toBe(401)
    expect((await app.request('/api/notas', { headers: { authorization: 'Bearer bad' } })).status).toBe(401)
    expect((await app.request('/api/otro', { headers: { authorization: 'Bearer good' } })).status).toBe(404)
  })

  test('its health needs no token', async () => {
    expect(await (await app.request('/api/health')).json()).toEqual({ ok: true, service: 'notas' })
  })
})

describe('forwarding to a service', () => {
  let seen: Headers | null = null
  const target = Bun.serve({
    port: 0,
    fetch: (request) => {
      seen = request.headers
      return Response.json({ ok: true })
    },
  })
  afterAll(() => target.stop())
  const base = `http://127.0.0.1:${target.port}`

  test('sends the token given, never the client’s', async () => {
    const request = new Request('http://gateway/api/x/whoami', { headers: { authorization: 'Bearer from-client', cookie: 'a=b' } })
    await runAsUser(USER, () => forward(request, base, 'Bearer for-x'))
    expect(seen!.get('authorization')).toBe('Bearer for-x')
    await forward(request, base)
    expect(seen!.get('authorization')).toBeNull()
  })

  test('a service that doesn’t answer is a 503', async () => {
    const answer = await forward(new Request('http://gateway/api/x/whoami'), 'http://127.0.0.1:1')
    expect(answer.status).toBe(503)
  })
})

describe('the request id', () => {
  const app = serve({ kind: 'none' })
  app.get('/api/x/id', (context) => context.json({ id: currentRequestId() }))

  test('a new one for each request, said in the answer and known while answering', async () => {
    const first = await app.request('/api/x/id')
    const second = await app.request('/api/x/id')
    const id = first.headers.get('x-request-id')
    expect(id).toMatch(/^[0-9a-f-]{36}$/)
    expect(await first.json()).toEqual({ id })
    expect(second.headers.get('x-request-id')).not.toBe(id)
  })

  test('the one it came with, if it looks like an id; else a new one', async () => {
    const kept = await app.request('/api/x/id', { headers: { 'x-request-id': 'gateway-12345678' } })
    expect(kept.headers.get('x-request-id')).toBe('gateway-12345678')
    const odd = await app.request('/api/x/id', { headers: { 'x-request-id': 'bad id with spaces' } })
    expect(odd.headers.get('x-request-id')).not.toBe('bad id with spaces')
  })

  test('passed on to the service a request is forwarded to', async () => {
    const upstream = Bun.serve({ port: 0, fetch: (request) => Response.json({ id: request.headers.get('x-request-id') }) })
    try {
      const answer = await runInRequest('gateway-87654321', () =>
        forward(new Request('http://gateway/api/x/a'), `http://localhost:${upstream.port}`),
      )
      expect(await answer.json()).toEqual({ id: 'gateway-87654321' })
    } finally {
      await upstream.stop(true)
    }
  })
})
