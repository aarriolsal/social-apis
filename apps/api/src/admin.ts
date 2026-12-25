// The administration (/api/admin, the web's /admin): only for administrators (requireAdmin),
// and everything that changes something is written down in the audit log.

import { Hono, type Context } from 'hono'
import type { NetworkApi } from '@social-apis/core/server'
import {
  adminSummary,
  databaseSize,
  deleteContent,
  emptiableTables,
  emptyTable,
  listAudit,
  pruneContent,
  recordAudit,
  resetDatabase,
  setAppSetting,
  tableCascades,
  vacuumDatabase,
  type Database,
  type User,
} from '@social-apis/db'
import { backupFile, BackupError, backupsAvailable, deleteBackup, listBackups, makeBackup } from './backups'
import { endpointKey, forgetAppConfig, loadAppConfig } from './appConfig'
import { forgetCurrentUser, requireAdmin } from './auth'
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

  // ---------------------------------------------------------------- database

  // Every table (rows, size, whether it can be emptied and what empties with it) and the copies.
  routes.get('/database', async (context) => {
    const db = context.get('db')
    const [size, cascades, emptiable] = await Promise.all([databaseSize(db), tableCascades(db), emptiableTables(db)])
    return context.json({
      name: size.name,
      bytes: size.bytes,
      tables: size.tables.map((table) => ({ ...table, emptiable: emptiable.includes(table.name), cascades: cascades[table.name] ?? [] })),
      backups_available: backupsAvailable(),
      backups: listBackups(),
    })
  })

  type Body = { confirm?: unknown; without_backup?: unknown; days?: unknown }
  const bodyOf = async (context: Context<AdminEnv>) => ((await context.req.json().catch(() => null)) ?? {}) as Body

  // Something that deletes: a copy first (unless `without_backup`, written down too), then it.
  const destructive = async (
    context: Context<AdminEnv>,
    body: Body,
    entry: { action: string; target?: string | null; details?: Record<string, unknown> },
    run: () => Promise<unknown>,
  ) => {
    const skip = body.without_backup === true
    try {
      const result = await audited(context, { ...entry, details: { ...entry.details, without_backup: skip } }, async () => {
        const backup = skip ? null : await makeBackup(`before-${entry.action.replace(/^database\./, '')}`)
        const done = await run()
        return { backup: backup?.name ?? null, done }
      })
      forgetAppConfig()
      forgetCurrentUser()
      return context.json({ ok: true, ...result })
    } catch (error) {
      if (error instanceof BackupError) return context.json({ error: 'backup_failed', message: error.message }, 409)
      throw error
    }
  }

  routes.post('/database/tables/:name/empty', async (context) => {
    const db = context.get('db')
    const table = context.req.param('name')
    const body = await bodyOf(context)
    if (!(await emptiableTables(db)).includes(table)) return context.json({ error: 'This table cannot be emptied' }, 400)
    if (body.confirm !== table) return context.json({ error: 'confirm_mismatch', message: 'Type the table name to confirm' }, 400)
    return destructive(context, body, { action: 'database.empty', target: table }, () => emptyTable(db, table))
  })

  // Posts and profiles not seen in `days` days (those of followed profiles stay).
  routes.post('/database/purge', async (context) => {
    const db = context.get('db')
    const body = await bodyOf(context)
    const days = body.days
    if (typeof days !== 'number' || !Number.isInteger(days) || days < 1 || days > 3650)
      return context.json({ error: 'Give days: 1-3650' }, 400)
    return destructive(context, body, { action: 'database.purge', details: { days } }, () => pruneContent(db, days))
  })

  routes.post('/database/content', async (context) => {
    const db = context.get('db')
    const body = await bodyOf(context)
    if (body.confirm !== (await databaseSize(db)).name)
      return context.json({ error: 'confirm_mismatch', message: 'Type the database name to confirm' }, 400)
    return destructive(context, body, { action: 'database.content' }, () => deleteContent(db))
  })

  routes.post('/database/reset', async (context) => {
    const db = context.get('db')
    const body = await bodyOf(context)
    if (body.confirm !== (await databaseSize(db)).name)
      return context.json({ error: 'confirm_mismatch', message: 'Type the database name to confirm' }, 400)
    return destructive(context, body, { action: 'database.reset' }, () => resetDatabase(db))
  })

  routes.post('/database/vacuum', async (context) => {
    await audited(context, { action: 'database.vacuum' }, () => vacuumDatabase(context.get('db')))
    return context.json({ ok: true })
  })

  routes.post('/database/backups', async (context) => {
    try {
      const backup = await audited(context, { action: 'backup.create' }, () => makeBackup('manual'))
      return context.json({ backup }, 201)
    } catch (error) {
      if (error instanceof BackupError) return context.json({ error: 'backup_failed', message: error.message }, 409)
      throw error
    }
  })

  routes.get('/database/backups/:name', async (context) => {
    const name = context.req.param('name')
    const file = backupFile(name)
    if (!file) return context.json({ error: 'Not Found' }, 404)
    await recordAudit(context.get('db'), { user: context.get('user'), action: 'backup.download', target: name, ok: true })
    return new Response(Bun.file(file), {
      headers: {
        'content-type': 'application/octet-stream',
        'content-disposition': `attachment; filename="${name}"`,
        'cache-control': 'no-store',
      },
    })
  })

  routes.delete('/database/backups/:name', async (context) => {
    const name = context.req.param('name')
    if (!backupFile(name)) return context.json({ error: 'Not Found' }, 404)
    await audited(context, { action: 'backup.delete', target: name }, async () => deleteBackup(name))
    return context.json({ ok: true })
  })

  // ?before=<id>: the next page.
  routes.get('/audit', async (context) => {
    const before = Number(context.req.query('before')) || undefined
    return context.json({ entries: await listAudit(context.get('db'), { limit: 50, before }) })
  })

  return routes
}
