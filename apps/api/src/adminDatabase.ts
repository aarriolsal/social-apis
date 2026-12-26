// The administration's database (/api/admin/database…): its tables, emptying and purging
// them (with a copy first), the media copies, vacuum and the backups.

import type { NetworkApi } from '@social-apis/core/server'
import {
  databaseSize,
  deleteContent,
  emptiableTables,
  emptyTable,
  pruneContent,
  recordAudit,
  resetDatabase,
  tableCascades,
  vacuumDatabase,
} from '@social-apis/db'
import { BackupError, backupsAvailable, deleteBackup, listBackups, makeBackup, openBackup } from './backups'
import { forgetAppConfig } from './appConfig'
import { forgetCurrentUser } from './auth'
import { resetUserSettings } from './users'
import { type MediaArchive } from './mediaArchive'
import { parseMediaChange } from './mediaSettings'
import { errorMessage } from '@social-apis/runtime'
import { readBody, readJson } from '@social-apis/core/server'
import { audited, type AdminEnv } from './adminCommon'
import type { Context, Hono } from 'hono'

type Body = { confirm?: unknown; without_backup?: unknown; days?: unknown }
const bodyOf = async (context: Context<AdminEnv>) => await readBody(context)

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

// What empties or deletes: a table, stale content, everything collected, the whole database.
const deletionRoutes = (routes: Hono<AdminEnv>) => {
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
    return destructive(context, body, { action: 'database.reset' }, async () => {
      const emptied = await resetDatabase(db)
      await resetUserSettings()
      return emptied
    })
  })
}

// The copies of the archive's photos and videos.
const mediaRoutes = (routes: Hono<AdminEnv>, apis: NetworkApi[], media?: MediaArchive) => {
  // The archive's photos and videos: the settings, how much they take, and emptying them.
  routes.get('/database/media', async (context) => {
    const db = context.get('db')
    if (!media) return context.json({ available: false })
    const [settings, usage] = await Promise.all([media.settings(db), media.usage(db)])
    return context.json({ available: media.available(), networks: apis.map((api) => api.id), settings, usage })
  })

  routes.put('/database/media', async (context) => {
    const db = context.get('db')
    if (!media?.available()) return context.json({ error: 'storage_unavailable', message: 'There is no storage for the copies' }, 409)
    const change = parseMediaChange(
      await readJson(context),
      apis.map((api) => api.id),
    )
    if (typeof change === 'string') return context.json({ error: change }, 400)
    const settings = await audited(context, { action: 'media.settings', details: { ...change } }, () =>
      media.save(db, change, context.get('user').id),
    )
    return context.json({ settings })
  })

  routes.post('/database/media/empty', async (context) => {
    const db = context.get('db')
    if (!media?.available()) return context.json({ error: 'storage_unavailable', message: 'There is no storage for the copies' }, 409)
    const result = await audited(context, { action: 'media.empty' }, () => media.empty(db))
    return context.json({ ok: true, ...result })
  })
}

// The tables as they are, vacuum and the backups.
const tableAndBackupRoutes = (routes: Hono<AdminEnv>) => {
  // Every table (rows, size, whether it can be emptied and what empties with it) and the copies.
  routes.get('/database', async (context) => {
    const db = context.get('db')
    // Storage not answering doesn't keep the rest from showing: it says why there are no copies.
    const copies = listBackups().then(
      (backups) => ({ backups, error: null }),
      (error: unknown) => ({ backups: [], error: errorMessage(error) }),
    )
    const [size, cascades, emptiable, listed] = await Promise.all([databaseSize(db), tableCascades(db), emptiableTables(db), copies])
    return context.json({
      name: size.name,
      bytes: size.bytes,
      tables: size.tables.map((table) => ({ ...table, emptiable: emptiable.includes(table.name), cascades: cascades[table.name] ?? [] })),
      backups_available: backupsAvailable(),
      backups: listed.backups,
      backups_error: listed.error,
    })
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
      if (error instanceof BackupError) return context.json({ error: 'backup_unavailable', message: error.message }, 409)
      throw error
    }
  })

  routes.get('/database/backups/:name', async (context) => {
    const name = context.req.param('name')
    const content = await openBackup(name).catch(() => null)
    if (!content) return context.json({ error: 'Not Found' }, 404)
    await recordAudit(context.get('db'), { user: context.get('user'), action: 'backup.download', target: name, ok: true })
    // Encrypted as it is: only who has the private key can read it.
    return new Response(content, {
      headers: {
        'content-type': 'application/octet-stream',
        'content-disposition': `attachment; filename="${name}"`,
        'cache-control': 'no-store',
      },
    })
  })

  routes.delete('/database/backups/:name', async (context) => {
    const name = context.req.param('name')
    try {
      const removed = await audited(context, { action: 'backup.delete', target: name }, () => deleteBackup(name))
      if (!removed) return context.json({ error: 'Not Found' }, 404)
      return context.json({ ok: true })
    } catch (error) {
      if (error instanceof BackupError) return context.json({ error: 'backup_unavailable', message: error.message }, 409)
      throw error
    }
  })
}

export const adminDatabaseRoutes = (routes: Hono<AdminEnv>, { apis, media }: { apis: NetworkApi[]; media?: MediaArchive }) => {
  tableAndBackupRoutes(routes)
  deletionRoutes(routes)
  mediaRoutes(routes, apis, media)
}
