// The background jobs' state and the Telegram index: /api/jobs.

import { Hono, type Context } from 'hono'
import { addTarget, jobStats, listTargets, removeTarget } from '@social-apis/db'
import { currentDatabase } from './library'
import { SETTINGS } from './worker'

const unavailable = (context: Context) =>
  context.json({ error: 'database_unavailable', message: 'No database (or not answering yet)' }, 503)

const USERNAME = /^[A-Za-z][A-Za-z0-9_]{3,31}$/

export const jobRoutes = new Hono()

// How the jobs go, their settings, and the Telegram index's channels.
jobRoutes.get('/', async (context) => {
  const db = currentDatabase()
  if (!db) return unavailable(context)
  const [stats, index] = await Promise.all([jobStats(db), listTargets(db, { network: 'telegram', sources: ['seed', 'discovered'] })])
  return context.json({ settings: SETTINGS, ...stats, telegram_index: index })
})

// Adds a Telegram channel to the index by hand (body { key }: its @name or t.me link).
jobRoutes.post('/targets', async (context) => {
  const db = currentDatabase()
  if (!db) return unavailable(context)
  const body = (await context.req.json().catch(() => null)) as { key?: unknown } | null
  const key =
    typeof body?.key === 'string'
      ? body.key
          .trim()
          .replace(/^@/, '')
          .replace(/^(?:https?:\/\/)?(?:t|telegram)\.me\/(?:s\/)?/i, '')
          .split(/[/?#]/)[0]
      : ''
  if (!USERNAME.test(key)) return context.json({ error: 'Invalid channel name' }, 400)
  // Checked like a found one (pending) before it's read.
  const target = await addTarget(db, {
    network: 'telegram',
    kind: 'profile',
    key,
    source: 'seed',
    state: 'pending',
    intervalMinutes: SETTINGS.indexMinutes,
    note: 'Añadido a mano',
  })
  return context.json({ ok: true, target }, 201)
})

// Takes a channel out of the index (what users follow goes when they unfollow it).
jobRoutes.delete('/targets', async (context) => {
  const db = currentDatabase()
  if (!db) return unavailable(context)
  const { network, kind, key } = context.req.query()
  if (!network || !kind || !key) return context.json({ error: 'Missing network, kind or key' }, 400)
  const found = (await listTargets(db, { network })).find(
    (target) => target.kind === kind && target.key.toLowerCase() === key.toLowerCase(),
  )
  if (found?.source === 'follow') return context.json({ error: 'Followed by someone: unfollow it instead' }, 409)
  await removeTarget(db, { network, kind, key })
  return context.json({ ok: true })
})
