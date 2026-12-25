// The administration (/api/admin, the web's /admin): only for administrators (requireAdmin),
// and everything that changes something is written down in the audit log.

import { Hono, type Context } from 'hono'
import { adminSummary, databaseSize, listAudit, recordAudit, type Database, type User } from '@social-apis/db'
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

export const adminRoutes = ({ health }: { health: ServicesHealth }) => {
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

  // ?before=<id>: the next page.
  routes.get('/audit', async (context) => {
    const before = Number(context.req.query('before')) || undefined
    return context.json({ entries: await listAudit(context.get('db'), { limit: 50, before }) })
  })

  return routes
}
