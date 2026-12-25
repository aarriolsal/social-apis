import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { Hono } from 'hono'

// Who the request's user is and what each role allows, as the database would answer.
let user = { id: '1', username: 'admin', name: 'Admin', role: 'admin', is_default: true, disabled_at: null as string | null }
const ROLES: Record<string, string[]> = {
  admin: ['network.*', 'admin.overview', 'admin.users', 'admin.roles'],
  user: ['network.*', 'archive.view'],
  auditor: ['admin.audit'],
}
mock.module('@social-apis/db', () => ({
  defaultUser: async () => user,
  findRole: async (_db: unknown, id: string) => (ROLES[id] ? { id, permissions: ROLES[id] } : null),
}))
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
})
