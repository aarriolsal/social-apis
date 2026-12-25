import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { Hono } from 'hono'

// Who the request's user is and what each role allows, as the users service would answer
// (it gives nothing to a disabled user or one whose role is gone: apps/users tests that).
let user = { id: '1', username: 'admin', name: 'Admin', role: 'admin', is_default: true, disabled_at: null as string | null }
const ROLES: Record<string, string[]> = {
  admin: ['network.*', 'admin.overview', 'admin.users', 'admin.roles'],
  user: ['network.*', 'archive.view'],
  auditor: ['admin.audit'],
}
let down = false
let asked = 0
mock.module('./users', () => ({
  usersAvailable: () => true,
  resolveUser: async () => {
    asked++
    if (down) throw new ServiceUnavailableError('users', 'The users service did not answer')
    return { ...user, role_name: user.role, permissions: user.disabled_at ? [] : (ROLES[user.role] ?? []) }
  },
}))
const { ServiceUnavailableError } = await import('@social-apis/core/server')
const { currentUser, forgetCurrentUser, requirePermission } = await import('./auth')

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
