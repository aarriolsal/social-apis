// The administration (/api/admin, the web's /admin): only for administrators (requireAdmin),
// and everything that changes something is written down in the audit log.

import { Hono, type Context } from 'hono'
import type { NetworkApi } from '@social-apis/core/server'
import { adminSummary, databaseSize, listAudit, recordAudit, setAppSetting, type Database, type User } from '@social-apis/db'
import { endpointKey, forgetAppConfig, loadAppConfig } from './appConfig'
import { requireAdmin } from './auth'
import { currentDatabase } from './library'
import { currentSettings } from './worker'

export type AdminEnv = { Variables: { user: User; db: Database } }

// Runs a change and writes down who did it and whether it worked. `details`: what tells the
// change apart (never secrets).
export const audited = async <T>(
  context: Context<AdminEnv>,
  { action, target, details }: { action: string; target?: string | null; details?: Record<string, unknown> },
  run: () => Promise<T>,
): Promise<T> => {
  const entry = { user: context.get('user'), action, target, details }
  try {
    const result = await run()
    await recordAudit(context.get('db'), { ...entry, ok: true })
    return result
  } catch (error) {
    await recordAudit(context.get('db'), {
      ...entry,
      details: { ...details, error: error instanceof Error ? error.message : String(error) },
      ok: false,
    })
    throw error
  }
}

const STARTED_AT = new Date().toISOString()

export type ServicesHealth = () => Promise<{ in_process: string[]; services: Record<string, 'ok' | 'down'> }>

export const adminRoutes = ({ apis, health }: { apis: NetworkApi[]; health: ServicesHealth }) => {
  const byId = new Map(apis.map((api) => [api.id, api]))
  const routes = new Hono<AdminEnv>()
  routes.use('*', requireAdmin(currentDatabase))

  // How the app is: its services, the database, the users and the jobs.
  routes.get('/overview', async (context) => {
    const db = context.get('db')
    const [services, size, summary, jobs] = await Promise.all([health(), databaseSize(db), adminSummary(db), currentSettings(db)])
    return context.json({
      started_at: STARTED_AT,
      runtime: `Bun ${Bun.version}`,
      ...services,
      database: { bytes: size.bytes, tables: size.tables.length },
      ...summary,
      jobs: { enabled: jobs.enabled, paused: jobs.paused },
    })
  })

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

  const toggle = (list: string[], item: string, enabled: boolean) =>
    enabled ? list.filter((each) => each !== item) : [...new Set([...list, item])]

  // Body { enabled }.
  routes.put('/networks/:id', async (context) => {
    const id = context.req.param('id')
    const body = (await context.req.json().catch(() => null)) as { enabled?: unknown } | null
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
    const body = (await context.req.json().catch(() => null)) as { path?: unknown; enabled?: unknown } | null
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

  // ?before=<id>: the next page.
  routes.get('/audit', async (context) => {
    const before = Number(context.req.query('before')) || undefined
    return context.json({ entries: await listAudit(context.get('db'), { limit: 50, before }) })
  })

  return routes
}
