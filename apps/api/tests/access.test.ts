import { describe, expect, mock, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { Hono } from 'hono'
import { allPermissions, DEFAULT_USER_PERMISSIONS, type Permission } from '@social-apis/core'

// The request's user has these permissions (auth.ts resolves them from their role).
let permissions: string[] = []
await mock.module('../src/auth', () => ({ currentUser: async () => ({ id: '1', permissions }) }))
let usersThere = true
await mock.module('../src/users', () => ({ usersAvailable: () => usersThere }))
const { accessGuard, mayAccess, mayChangeRole, mayChangeUser, requiredPermissions, RULES } = await import('../src/access')
const { createRegistry, setAppServices } = await import('../src/registry')

const NETWORKS = ['threads', 'instagram', 'x', 'tiktok', 'telegram']
const request = (method: string, url: string) => {
  const parsed = new URL(url, 'http://app')
  return { method, path: parsed.pathname, query: parsed.searchParams }
}
const required = (method: string, url: string) => requiredPermissions(request(method, url), NETWORKS)
const may = (granted: readonly string[], method: string, url: string) => mayAccess(granted, request(method, url), NETWORKS)

describe('what each route needs', () => {
  test('personal routes and the app itself are open', () => {
    for (const [method, url] of [
      ['GET', '/api/me'],
      ['PATCH', '/api/me/settings'],
      ['GET', '/api/library'],
      ['PUT', '/api/library/favorites'],
      ['DELETE', '/api/library/history?networks=x'],
      ['GET', '/api/config'],
      ['GET', '/api/health'],
      ['GET', '/api/accounts'],
    ])
      expect(required(method, url)).toBeNull()
  })

  test('the app’s own services: the permission each announces, or open with none; nothing while not beating', () => {
    const registry = createRegistry({ networks: ['threads', 'instagram', 'x', 'tiktok', 'telegram'] })
    setAppServices(registry)
    const beat = (service: string, permission: string | null) => ({
      v: 1,
      service,
      instance: 'one',
      state: 'running',
      version: 'dev',
      started_at: new Date().toISOString(),
      at: new Date().toISOString(),
      interval_ms: 10_000,
      memory: { rss: 1, heap: 1 },
      checks: {},
      http: { port: 3201, permission },
    })
    expect(required('GET', '/api/notas/list')).toBeNull()
    registry.hear('svc.notas.heartbeat', beat('notas', 'archive.view'))
    registry.hear('svc.avisos.heartbeat', beat('avisos', null))
    expect(required('GET', '/api/notas/list')).toEqual(['archive.view'])
    expect(required('POST', '/api/notas')).toEqual(['archive.view'])
    expect(required('GET', '/api/avisos')).toBeNull()
    // A permission the catalog doesn't know: the registry doesn't take that service at all.
    registry.hear('svc.raro.heartbeat', beat('raro', 'nothing.like.this'))
    expect(required('GET', '/api/raro')).toBeNull()
    // A service can't take over the administration's rules.
    registry.hear('svc.admin.heartbeat', beat('admin', null))
    expect(required('GET', '/api/admin/users')).toEqual(['admin.users'])
  })

  test('the networks: each its own', () => {
    expect(required('GET', '/api/x/users/NASA')).toEqual(['network.x'])
    expect(required('GET', '/api/tiktok')).toEqual(['network.tiktok'])
    expect(required('GET', '/api/myspace/users/tom')).toBeNull()
  })

  test('the administration: each part its own permission', () => {
    expect(required('GET', '/api/admin/overview')).toEqual(['admin.overview'])
    expect(required('PUT', '/api/admin/networks/x')).toEqual(['admin.networks'])
    expect(required('PUT', '/api/admin/networks/x/endpoints')).toEqual(['admin.networks'])
    expect(required('GET', '/api/admin/database')).toEqual(['admin.database'])
    expect(required('POST', '/api/admin/database/vacuum')).toEqual(['admin.database'])
    expect(required('POST', '/api/admin/database/backups')).toEqual(['admin.database'])
    expect(required('GET', '/api/admin/database/backups/a.dump')).toEqual(['admin.database'])
    expect(required('DELETE', '/api/admin/database/backups/a.dump')).toEqual(['admin.database.destructive'])
    for (const path of ['tables/posts/empty', 'purge', 'content', 'reset'])
      expect(required('POST', `/api/admin/database/${path}`)).toEqual(['admin.database.destructive'])
    expect(required('GET', '/api/admin/users/1/accounts')).toEqual(['admin.users'])
    expect(required('GET', '/api/admin/roles')).toEqual(['admin.roles', 'admin.users'])
    expect(required('PATCH', '/api/admin/roles/editor')).toEqual(['admin.roles'])
    expect(required('GET', '/api/admin/audit')).toEqual(['admin.audit'])
  })

  test('the collection: seeing, managing, and its settings', () => {
    expect(required('GET', '/api/jobs')).toEqual(['collect.view'])
    expect(required('GET', '/api/jobs/settings')).toEqual(['collect.view'])
    expect(required('POST', '/api/jobs/topics/run')).toEqual(['collect.manage'])
    expect(required('DELETE', '/api/jobs/targets/3')).toEqual(['collect.manage'])
    expect(required('PUT', '/api/jobs/settings')).toEqual(['admin.collection'])
  })

  test('kept content: the archive, the collection, or the network it is of', () => {
    expect(required('GET', '/api/content/search?q=hola')).toEqual(['archive.view', 'collect.view'])
    expect(required('GET', '/api/content/search/stats?q=hola')).toEqual(['archive.view', 'collect.view'])
    expect(required('GET', '/api/content/search?network=tiktok&origin=trend')).toEqual(['network.tiktok', 'archive.view', 'collect.view'])
    expect(required('GET', '/api/content/profiles/x/NASA')).toEqual(['network.x', 'archive.view', 'collect.view'])
    expect(required('GET', '/api/content/stats')).toEqual(['archive.view'])
    expect(required('GET', '/api/content/hashtags')).toEqual(['archive.view'])
    expect(required('GET', '/api/content/search?network=myspace')).toEqual(['archive.view', 'collect.view'])
  })

  test('statistics, accounts and downloads', () => {
    expect(required('GET', '/api/stats')).toEqual(['stats.view'])
    expect(required('POST', '/api/accounts/x/session')).toEqual(['accounts.connect'])
    expect(required('DELETE', '/api/accounts/x')).toEqual(['accounts.connect'])
    expect(required('GET', '/api/accounts/x')).toBeNull()
    expect(required('GET', '/api/download?url=a')).toContain('network.*')
  })
})

describe('who may', () => {
  const viewer: Permission[] = ['network.x', 'archive.view']

  test('the administrator, everything', () => {
    for (const [method, url] of [
      ['POST', '/api/admin/database/reset'],
      ['GET', '/api/stats'],
      ['GET', '/api/telegram/channels/durov'],
      ['PUT', '/api/jobs/settings'],
    ])
      expect(may(allPermissions(), method, url)).toBe(true)
  })

  test('a new user: the app, not the administration', () => {
    expect(may(DEFAULT_USER_PERMISSIONS, 'GET', '/api/threads/users/zuck')).toBe(true)
    expect(may(DEFAULT_USER_PERMISSIONS, 'POST', '/api/jobs/topics/run')).toBe(true)
    expect(may(DEFAULT_USER_PERMISSIONS, 'GET', '/api/admin/overview')).toBe(false)
    expect(may(DEFAULT_USER_PERMISSIONS, 'PUT', '/api/jobs/settings')).toBe(false)
  })

  test('a role limited to one network and the archive', () => {
    expect(may(viewer, 'GET', '/api/x/users/NASA')).toBe(true)
    expect(may(viewer, 'GET', '/api/tiktok/users/nasa')).toBe(false)
    expect(may(viewer, 'GET', '/api/content/search?q=nasa')).toBe(true)
    expect(may(viewer, 'GET', '/api/stats')).toBe(false)
    expect(may(viewer, 'POST', '/api/accounts/x/session')).toBe(false)
    expect(may(viewer, 'GET', '/api/download?url=a')).toBe(true)
    expect(may(['archive.view'], 'GET', '/api/download?url=a')).toBe(false)
  })

  test('seeing the database is not deleting from it', () => {
    expect(may(['admin.database'], 'POST', '/api/admin/database/backups')).toBe(true)
    expect(may(['admin.database'], 'POST', '/api/admin/database/reset')).toBe(false)
    expect(may(['admin.database'], 'DELETE', '/api/admin/database/backups/a.dump')).toBe(false)
  })
})

describe('every route of the API has its rule', () => {
  // Read from the sources, so a route added without a rule fails here.
  const routesOf = (file: string, base: string) =>
    [...readFileSync(new URL(file, import.meta.url), 'utf8').matchAll(/routes\.(get|post|put|patch|delete)\('([^']+)'/g)].map(
      ([, method, path]) => [method.toUpperCase(), `${base}${path === '/' ? '' : path}`.replace(/:(\w+)/g, 'p')] as const,
    )

  test('the administration: a specific rule for each one (never the catch-all)', () => {
    const catchAll = RULES.findIndex((rule) => rule.name === 'admin')
    const routes = ['admin', 'adminUsers', 'adminRoles', 'adminDatabase'].flatMap((file) => routesOf(`../src/${file}.ts`, '/api/admin'))
    expect(routes.length).toBeGreaterThan(20)
    for (const [method, path] of routes) {
      const index = RULES.findIndex((rule) => rule.allow(request(method, path), NETWORKS))
      expect({ route: `${method} ${path}`, specific: index >= 0 && index < catchAll }).toEqual({
        route: `${method} ${path}`,
        specific: true,
      })
    }
  })

  test('statistics, collection and archive need a permission', () => {
    for (const [file, base] of [
      ['../src/stats.ts', '/api/stats'],
      ['../src/jobs.ts', '/api/jobs'],
    ] as const)
      for (const [method, path] of routesOf(file, base))
        expect({ route: `${method} ${path}`, open: !required(method, path) }).toEqual({ route: `${method} ${path}`, open: false })
    const content = [...readFileSync(new URL('../src/content.ts', import.meta.url), 'utf8').matchAll(/contentRoutes\.get\('([^']+)'/g)]
    expect(content.length).toBeGreaterThan(4)
    for (const [, path] of content) expect(required('GET', `/api/content${path.replace(/:(\w+)/g, 'p')}`)).not.toBeNull()
  })
})

describe('accessGuard', () => {
  const app = (database: unknown) => {
    const routes = new Hono()
    routes.use(
      '/api/*',
      accessGuard(NETWORKS, () => database as never),
    )
    routes.all('/api/*', (context) => context.text('ok'))
    return routes
  }

  test('403 when the role does not allow it, through when it does or the route is open', async () => {
    permissions = ['network.x']
    expect((await app({}).request('/api/x/users/NASA')).status).toBe(200)
    expect((await app({}).request('/api/stats')).status).toBe(403)
    expect(await (await app({}).request('/api/stats')).json()).toMatchObject({ error: 'forbidden' })
    expect((await app({}).request('/api/me')).status).toBe(200)
  })

  test('without users (no bus: development), everything is open', async () => {
    permissions = []
    usersThere = false
    expect((await app({}).request('/api/stats')).status).toBe(200)
    usersThere = true
  })

  test('without a database there are no roles: everything is open', async () => {
    permissions = []
    expect((await app(null).request('/api/admin/database/reset', { method: 'POST' })).status).toBe(200)
  })
})

describe('nobody gives themselves more than they have', () => {
  const admin = { id: 'a', role: 'admin' }
  const manager = { id: 'm', role: 'managers' }
  const ana = { id: 'n', role: 'user' }
  const otherAdmin = { id: 'b', role: 'admin' }

  test('an administrator may do anything to any user', () => {
    expect(mayChangeUser(admin, otherAdmin, 'user')).toBe(true)
    expect(mayChangeUser(admin, null, 'admin')).toBe(true)
    expect(mayChangeUser(admin, admin, 'admin')).toBe(true)
  })

  test('who manages users without being an administrator: not the administrator role, nor their own role', () => {
    expect(mayChangeUser(manager, ana, 'managers')).toBe(true)
    expect(mayChangeUser(manager, null, 'user')).toBe(true)
    expect(mayChangeUser(manager, ana, 'admin')).toBe(false)
    expect(mayChangeUser(manager, null, 'admin')).toBe(false)
    expect(mayChangeUser(manager, otherAdmin)).toBe(false)
    expect(mayChangeUser(manager, manager, 'user')).toBe(false)
    // Their own name, yes.
    expect(mayChangeUser(manager, manager)).toBe(true)
  })

  test('who manages roles without being an administrator: not their own', () => {
    expect(mayChangeRole(manager, 'editors')).toBe(true)
    expect(mayChangeRole(manager, 'managers')).toBe(false)
    expect(mayChangeRole(admin, 'admin')).toBe(true)
  })
})
