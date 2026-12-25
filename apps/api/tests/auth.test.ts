import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { Hono } from 'hono'

// Who the request's user is and what each role allows, as the users service would answer
// (it gives nothing to a disabled user or one whose role is gone: apps/users tests that).
let user = {
  id: '00000000-0000-4000-8000-000000000001',
  username: 'admin',
  name: 'Admin',
  role: 'admin',
  is_default: true,
  disabled_at: null as string | null,
}
const ROLES: Record<string, string[]> = {
  admin: ['network.*', 'admin.overview', 'admin.users', 'admin.roles'],
  user: ['network.*', 'archive.view'],
  auditor: ['admin.audit'],
}
const others = new Map<string, typeof user>()
let down = false
let asked = 0
mock.module('../src/users', () => ({
  usersAvailable: () => true,
  resolveUser: async (id: string | null) => {
    asked++
    if (down) throw new ServiceUnavailableError('users', 'The users service did not answer')
    const who = id === null || id === user.id ? user : (others.get(id) ?? null)
    return who && { ...who, role_name: who.role, permissions: who.disabled_at ? [] : (ROLES[who.role] ?? []) }
  },
}))
const { ServiceUnavailableError } = await import('@social-apis/core/server')
const { currentUser, forgetCurrentUser, requirePermission } = await import('../src/auth')

const app = (database: unknown, ...permissions: Parameters<typeof requirePermission> extends [unknown, ...infer P] ? P : never) => {
  const routes = new Hono()
  routes.use(
    '*',
    requirePermission(() => database as never, ...permissions),
  )
  routes.get('/', (context) => context.text('ok'))
  return routes
}

const as = (role: string, disabled = false) => {
  user = { ...user, role, disabled_at: disabled ? '2026-01-01T00:00:00Z' : null }
  forgetCurrentUser()
}

describe('requirePermission', () => {
  beforeEach(() => as('admin'))

  test('needs the database', async () => {
    expect((await app(null).request('/')).status).toBe(503)
  })

  test('with no permission named: anyone with some administration permission', async () => {
    expect((await app({}).request('/')).status).toBe(200)
    as('auditor')
    expect((await app({}).request('/')).status).toBe(200)
    as('user')
    expect((await app({}).request('/')).status).toBe(403)
  })

  test('with permissions: any of them', async () => {
    as('auditor')
    expect((await app({}, 'admin.audit').request('/')).status).toBe(200)
    expect((await app({}, 'admin.users').request('/')).status).toBe(403)
    expect((await app({}, 'admin.users', 'admin.audit').request('/')).status).toBe(200)
  })

  test('network.* allows each network', async () => {
    as('user')
    expect((await app({}, 'network.tiktok').request('/')).status).toBe(200)
  })

  test('a disabled user may do nothing, whatever their role', async () => {
    as('admin', true)
    expect((await app({}).request('/')).status).toBe(403)
    expect((await currentUser({} as never, {} as never)).permissions).toEqual([])
  })

  test('a role that no longer exists allows nothing', async () => {
    as('gone')
    expect((await currentUser({} as never, {} as never)).permissions).toEqual([])
  })

  test('asked once in a while, and again at once after a change', async () => {
    const before = asked
    await currentUser({} as never, {} as never)
    await currentUser({} as never, {} as never)
    expect(asked).toBe(before + 1)
    forgetCurrentUser()
    await currentUser({} as never, {} as never)
    expect(asked).toBe(before + 2)
  })

  test('the users service down: the last answer serves a while; with none, a 503', async () => {
    await currentUser({} as never, {} as never)
    down = true
    const realNow = Date.now
    Date.now = () => realNow() + 6000
    try {
      expect((await currentUser({} as never, {} as never)).username).toBe('admin')
      forgetCurrentUser()
      await expect(currentUser({} as never, {} as never)).rejects.toThrow('did not answer')
    } finally {
      Date.now = realNow
      down = false
    }
  })
})

// ---------------------------------------------------------------- with the login

const { connectLogin } = await import('../src/login')
const { forgetSessionsOf, internalRequest, reauthGuard, sessionGuard, SESSION_COOKIE } = await import('../src/auth')
const { authRoutes } = await import('../src/authRoutes')

const ANA = '00000000-0000-4000-8000-0000000000aa'
const TOKEN = 'a'.repeat(43)
const ANA_TOKEN = 'b'.repeat(43)
const PENDING = 'p'.repeat(43)
const future = new Date(Date.now() + 86_400_000).toISOString()
const session = (userId: string, needsTotp = false) => ({
  id: `s-${userId}`,
  user_id: userId,
  amr: needsTotp ? ['pwd'] : ['pwd', 'otp'],
  needs_totp: needsTotp,
  created_at: new Date().toISOString(),
  expires_at: future,
  reauth_at: null as string | null,
})
const EXTENSION = `ext_${'e'.repeat(43)}`

// The auth service, as the bus would answer: what each request got, and the answers.
const sent: { action: string; data: Record<string, unknown> }[] = []
let sessions: Record<string, ReturnType<typeof session>> = {}
let loginAnswer: unknown = { ok: false, error: 'invalid_credentials' }
const revokedHandlers: ((message: { subject: string; data: unknown; respond: () => void }) => void)[] = []
const fakeBus = {
  request: async (subject: string, data: unknown) => {
    const action = subject.slice('rpc.auth.user.'.length)
    sent.push({ action, data: data as Record<string, unknown> })
    const request = data as { token?: string }
    if (action === 'session') return { ok: true, result: sessions[request.token ?? ''] ?? null }
    if (action === 'status') return { ok: true, result: { setup_needed: false } }
    if (action === 'login' || action === 'login-totp') return loginAnswer
    if (action === 'logout') return { ok: true, result: true }
    if (action === 'extension') return { ok: true, result: request.token === EXTENSION ? { id: 'x1', user_id: ANA } : null }
    return { ok: false, error: 'invalid_request' }
  },
  subscribe: (_subject: string, handler: (typeof revokedHandlers)[number]) => {
    revokedHandlers.push(handler)
    return () => {}
  },
}

const guarded = () => {
  const routes = new Hono()
  routes.use('/api/*', sessionGuard)
  routes.use('/api/*', reauthGuard)
  routes.route('/api/auth', authRoutes)
  routes.get('/api/me', async (context) => context.json(await currentUser(null, context)))
  routes.get('/api/health', (context) => context.text('ok'))
  // As createServer answers it.
  routes.onError((error, context) =>
    error instanceof ServiceUnavailableError ? context.json({ error: 'service_unavailable' }, 503) : context.text('error', 500),
  )
  routes.get('/api/x/users/:name', async (context) => context.json(await currentUser(null, context)))
  routes.get('/api/accounts', async (context) => context.json(await currentUser(null, context)))
  routes.patch('/api/admin/users/:id', async (context) => context.json({ body: await context.req.json() }))
  routes.post('/api/admin/database/purge', (context) => context.json({ ok: true }))
  return routes
}
// The JSON of an answer, to look into.
const json = async (answer: Response | Promise<Response>) => (await (await answer).json()) as Record<string, any>
const withCookie = (token: string, extra = '') => ({ headers: { cookie: `${SESSION_COOKIE}=${token}${extra}` } })

describe('with the login', () => {
  beforeEach(() => {
    connectLogin(fakeBus as never)
    as('admin')
    others.clear()
    others.set(ANA, { id: ANA, username: 'ana', name: 'Ana', role: 'user', is_default: false, disabled_at: null })
    sessions = { [TOKEN]: session(user.id), [ANA_TOKEN]: session(ANA) }
    sent.length = 0
    for (const token of [TOKEN, ANA_TOKEN]) forgetSessionsOf(sessions[token].user_id)
  })

  test('without a session only the sign-in and the health answer', async () => {
    const app = guarded()
    expect((await app.request('/api/x/users/nasa')).status).toBe(401)
    expect(await json(app.request('/api/me'))).toMatchObject({ error: 'unauthenticated' })
    expect((await app.request('/api/health')).status).toBe(200)
    expect((await app.request('/api/auth/session')).status).toBe(200)
    // A cookie that isn't a token isn't even asked about.
    expect((await app.request('/api/me', withCookie('nope'))).status).toBe(401)
    expect(sent.filter((each) => each.action === 'session')).toHaveLength(0)
  })

  test('each request is the session’s user, asked once in a while', async () => {
    const app = guarded()
    const me = await json(app.request('/api/me', withCookie(ANA_TOKEN)))
    expect(me).toMatchObject({ id: ANA, username: 'ana', permissions: ROLES.user })
    await app.request('/api/x/users/nasa', withCookie(ANA_TOKEN))
    expect(sent.filter((each) => each.action === 'session')).toHaveLength(1)
    expect((await json(app.request('/api/me', withCookie(TOKEN)))).username).toBe('admin')
  })

  test('ended sessions are forgotten at once when the auth service says so', async () => {
    const app = guarded()
    expect((await app.request('/api/me', withCookie(ANA_TOKEN))).status).toBe(200)
    delete sessions[ANA_TOKEN]
    for (const handler of revokedHandlers) handler({ subject: 'svc.auth.sessions-revoked', data: { user_id: ANA }, respond: () => {} })
    forgetSessionsOf(ANA)
    expect((await app.request('/api/me', withCookie(ANA_TOKEN))).status).toBe(401)
  })

  test('the auth service down: the last answer about a session serves a while', async () => {
    const app = guarded()
    expect((await app.request('/api/me', withCookie(ANA_TOKEN))).status).toBe(200)
    const realRequest = fakeBus.request
    fakeBus.request = async () => {
      throw new Error('no responders')
    }
    const realNow = Date.now
    Date.now = () => realNow() + 60_000
    try {
      expect((await app.request('/api/me', withCookie(ANA_TOKEN))).status).toBe(200)
      // One it never saw: 503, not a way in.
      expect((await app.request('/api/me', withCookie(TOKEN))).status).toBe(503)
      Date.now = () => realNow() + 11 * 60_000
      expect((await app.request('/api/me', withCookie(ANA_TOKEN))).status).toBe(503)
    } finally {
      Date.now = realNow
      fakeBus.request = realRequest
    }
  })

  test('an administrator without a second factor: nothing but who they are', async () => {
    sessions[TOKEN] = session(user.id, true)
    const app = guarded()
    expect((await app.request('/api/x/users/nasa', withCookie(TOKEN))).status).toBe(403)
    const me = await json(app.request('/api/me', withCookie(TOKEN)))
    expect(me.permissions).toEqual([])
    expect(me.session.needs_totp).toBe(true)
  })

  test('a disabled user’s session is no good', async () => {
    others.set(ANA, { ...others.get(ANA)!, disabled_at: '2026-01-01T00:00:00Z' })
    expect((await guarded().request('/api/me', withCookie(ANA_TOKEN))).status).toBe(401)
  })

  test('the background jobs’ own requests are the default user’s; one from outside is not', async () => {
    const app = guarded()
    expect((await json(app.fetch(internalRequest('http://localhost/api/me')))).username).toBe('admin')
    expect((await app.fetch(new Request('http://localhost/api/me'))).status).toBe(401)
  })

  test('signing in: HttpOnly, Secure, SameSite=Strict cookies; the token never in the body', async () => {
    const app = guarded()
    const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
      app.request(path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })

    loginAnswer = { ok: false, error: 'too_many_attempts', retry_after: 30 }
    const limited = await post('/api/auth/login', { username: 'ana', password: 'x' })
    expect(limited.status).toBe(429)
    expect(limited.headers.get('retry-after')).toBe('30')

    loginAnswer = { ok: true, result: { kind: 'totp', pending: PENDING } }
    const first = await post('/api/auth/login', { username: 'ana', password: 'x' })
    expect(await first.json()).toEqual({ step: 'totp' })
    const pendingCookie = first.headers.get('set-cookie') ?? ''
    expect(pendingCookie).toContain(`__Host-pending=${PENDING}`)
    expect(pendingCookie).toMatch(/HttpOnly/i)
    expect(pendingCookie).toMatch(/Secure/i)
    expect(pendingCookie).toMatch(/SameSite=Strict/i)

    expect((await post('/api/auth/login/totp', { code: '123456' })).status).toBe(401)
    loginAnswer = { ok: true, result: { token: TOKEN, user_id: ANA, expires_at: future, needs_totp: false } }
    const second = await post('/api/auth/login/totp', { code: '123456' }, { cookie: `__Host-pending=${PENDING}` })
    const body = await second.text()
    expect(body).not.toContain(TOKEN)
    expect(second.headers.get('set-cookie')).toContain(`${SESSION_COOKIE}=${TOKEN}`)
    expect(sent.find((each) => each.action === 'login-totp')?.data).toMatchObject({ pending: PENDING, code: '123456' })

    const out = await app.request('/api/auth/logout', { method: 'POST', ...withCookie(TOKEN) })
    expect(out.headers.get('set-cookie')).toMatch(new RegExp(`${SESSION_COOKIE}=;`))
    expect(sent.find((each) => each.action === 'logout')?.data).toMatchObject({ token: TOKEN })
  })

  test('in the whole server (createServer): whose the request is never fails without a session', async () => {
    const { createServer } = await import('@social-apis/core/server')
    const { requestUserId } = await import('../src/auth')
    const server = createServer({ apis: [], userOf: (context) => requestUserId({} as never, context), guards: [sessionGuard] })
    server.get('/api/health', (context) => context.text('ok'))
    server.get('/api/me', async (context) => context.json(await currentUser(null, context)))
    expect((await server.request('/api/health')).status).toBe(200)
    expect((await server.request('/api/me')).status).toBe(401)
    expect((await json(server.request('/api/me', withCookie(ANA_TOKEN)))).username).toBe('ana')
  })

  test('what’s dangerous needs having proved who one is in the last 10 minutes', async () => {
    const app = guarded()
    const patch = (body: unknown) =>
      app.request('/api/admin/users/1', {
        method: 'PATCH',
        headers: { cookie: `${SESSION_COOKIE}=${TOKEN}`, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
    const purge = () => app.request('/api/admin/database/purge', { method: 'POST', ...withCookie(TOKEN) })
    expect(await json(purge())).toMatchObject({ error: 'reauth_required' })
    // A name is not dangerous; a role is. The route still gets the body.
    expect(await json(patch({ name: 'Otro' }))).toEqual({ body: { name: 'Otro' } })
    expect((await patch({ role: 'admin' })).status).toBe(403)
    sessions[TOKEN] = { ...session(user.id), reauth_at: new Date().toISOString() }
    forgetSessionsOf(user.id)
    expect((await purge()).status).toBe(200)
    expect(await json(patch({ role: 'admin' }))).toEqual({ body: { role: 'admin' } })
    sessions[TOKEN] = { ...session(user.id), reauth_at: new Date(Date.now() - 11 * 60_000).toISOString() }
    forgetSessionsOf(user.id)
    expect((await purge()).status).toBe(403)
  })

  test('a paired extension’s token: only the accounts’ list and sending a session, as its user', async () => {
    const app = guarded()
    const bearer = (token: string) => ({ headers: { authorization: `Bearer ${token}` } })
    expect((await json(app.request('/api/accounts', bearer(EXTENSION)))).username).toBe('ana')
    expect((await app.request('/api/x/users/nasa', bearer(EXTENSION))).status).toBe(401)
    expect((await app.request('/api/me', bearer(EXTENSION))).status).toBe(401)
    expect((await app.request('/api/accounts', bearer(`ext_${'z'.repeat(43)}`))).status).toBe(401)
    // Revoked: forgotten when the auth service says so.
    forgetSessionsOf(ANA)
  })

  test('without a bus there is no login (development): the default user', async () => {
    connectLogin(null)
    expect((await json(guarded().request('/api/me'))).username).toBe('admin')
  })
})
