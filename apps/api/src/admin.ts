// The administration (/api/admin, the web's /admin): for whoever's role has some of its
// permissions, each part for its own (access.ts says which), and everything that changes
// something is written down in the audit log.

import { Hono } from 'hono'
import type { NetworkApi } from '@social-apis/core/server'
import { adminSummary, databaseSize, listAudit, setAppSetting } from '@social-apis/db'
import { endpointKey, forgetAppConfig, loadAppConfig } from './appConfig'
import type { ServicesStatus } from './services'
import { requirePermission } from './auth'
import { currentDatabase } from './library'
import { currentSettings } from './worker'
import { listUsers } from './users'
import { type MediaArchive } from './mediaArchive'
import { readBody } from '@social-apis/core/server'
import { audited, type AdminEnv } from './adminCommon'
import { adminUserRoutes, type AccountsAs } from './adminUsers'
import { adminRoleRoutes } from './adminRoles'
import { adminDatabaseRoutes } from './adminDatabase'

const STARTED_AT = new Date().toISOString()

export type ServicesHealth = () => Promise<{ in_process: string[]; services: Record<string, 'ok' | 'down'> }>

const toggle = (list: string[], item: string, enabled: boolean) =>
  enabled ? list.filter((each) => each !== item) : [...new Set([...list, item])]

// The networks: each one on or off, and each of its endpoints.
const adminNetworkRoutes = (routes: Hono<AdminEnv>, { apis, health }: { apis: NetworkApi[]; health: ServicesHealth }) => {
  const byId = new Map(apis.map((api) => [api.id, api]))
  // Every network: whether it's on, whether its service answers, and its endpoints (each on
  // or off).
  routes.get('/networks', async (context) => {
    const [config, services] = await Promise.all([loadAppConfig(context.get('db')), health()])
    return context.json({
      networks: apis.map((api) => ({
        id: api.id,
        enabled: !config.disabled_networks.includes(api.id),
        service: services.in_process.includes(api.id) ? 'in_process' : (services.services[api.id] ?? 'down'),
        endpoints: api.catalog.endpoints.map((endpoint) => ({
          path: endpoint.path,
          group: endpoint.group,
          summary: endpoint.summary,
          enabled: !config.disabled_endpoints.includes(endpointKey(api.id, endpoint.path)),
        })),
      })),
    })
  })

  // Body { enabled }.
  routes.put('/networks/:id', async (context) => {
    const id = context.req.param('id')
    const body = await readBody(context)
    if (!byId.has(id)) return context.json({ error: 'Unknown network' }, 404)
    if (typeof body?.enabled !== 'boolean') return context.json({ error: 'Give enabled: true or false' }, 400)
    const enabled = body.enabled
    const db = context.get('db')
    await audited(context, { action: enabled ? 'network.enable' : 'network.disable', target: id }, async () => {
      forgetAppConfig()
      const config = await loadAppConfig(db)
      await setAppSetting(db, 'disabled_networks', toggle(config.disabled_networks, id, enabled), context.get('user').id)
      forgetAppConfig()
    })
    return context.json({ ok: true })
  })

  // Body { path, enabled }: the path as in the catalog.
  routes.put('/networks/:id/endpoints', async (context) => {
    const api = byId.get(context.req.param('id'))
    const body = await readBody(context)
    if (!api) return context.json({ error: 'Unknown network' }, 404)
    const path = api.catalog.endpoints.find((endpoint) => endpoint.path === body?.path)?.path
    if (!path) return context.json({ error: 'Unknown endpoint' }, 404)
    if (typeof body?.enabled !== 'boolean') return context.json({ error: 'Give enabled: true or false' }, 400)
    const enabled = body.enabled
    const db = context.get('db')
    await audited(context, { action: enabled ? 'endpoint.enable' : 'endpoint.disable', target: endpointKey(api.id, path) }, async () => {
      forgetAppConfig()
      const config = await loadAppConfig(db)
      await setAppSetting(
        db,
        'disabled_endpoints',
        toggle(config.disabled_endpoints, endpointKey(api.id, path), enabled),
        context.get('user').id,
      )
      forgetAppConfig()
    })
    return context.json({ ok: true })
  })
}

export const adminRoutes = ({
  apis,
  health,
  status,
  accountsAs,
  media,
}: {
  apis: NetworkApi[]
  // The copies of the archive's photos and videos (mediaArchive.ts).
  media?: MediaArchive
  health: ServicesHealth
  // How every service is, from the watchdog (services.ts).
  status: () => Promise<ServicesStatus>
  accountsAs: AccountsAs
}) => {
  const routes = new Hono<AdminEnv>()
  // The user and the database for every route (403 for who may not enter at all; each part's
  // own permission was checked before, by access.ts).
  routes.use('*', requirePermission(currentDatabase))

  // How the app is: its services, the database, the users and the jobs.
  routes.get('/overview', async (context) => {
    const db = context.get('db')
    const [services, size, summary, jobs, users] = await Promise.all([
      status(),
      databaseSize(db),
      adminSummary(db),
      currentSettings(db),
      listUsers().catch(() => null),
    ])
    return context.json({
      started_at: STARTED_AT,
      runtime: `Bun ${Bun.version}`,
      services,
      database: { bytes: size.bytes, tables: size.tables.length },
      ...summary,
      // The users service not answering doesn't keep the rest from showing.
      users: users && {
        total: users.length,
        admins: users.filter((user) => user.role === 'admin' && !user.disabled_at).length,
        disabled: users.filter((user) => user.disabled_at).length,
      },
      jobs: { enabled: jobs.enabled, paused: jobs.paused },
    })
  })

  adminNetworkRoutes(routes, { apis, health })
  adminUserRoutes(routes, { accountsAs })
  adminRoleRoutes(routes, { apis })
  adminDatabaseRoutes(routes, { apis, media })

  // ?before=<id>: the next page.
  routes.get('/audit', async (context) => {
    const before = Number(context.req.query('before')) || undefined
    return context.json({ entries: await listAudit(context.get('db'), { limit: 50, before }) })
  })

  return routes
}
