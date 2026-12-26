// The «Estadísticas» page's API (/api/stats): everything it shows, in one answer.

import { Hono } from 'hono'
import { statsOverview } from '@social-apis/db'
import { currentDatabase, userOf } from './library'

const PERIODS = [7, 30, 90] as const

const validTimeZone = (value: string | undefined) => {
  if (!value || value.length > 64) return 'UTC'
  try {
    // Throws for a time zone it does not know.
    Intl.DateTimeFormat('en', { timeZone: value })
    return value
  } catch {
    return 'UTC'
  }
}

export const statsRoutes = new Hono()

// ?days=7|30|90 (30), &network=, &tz= (the viewer's IANA time zone, for days and hours).
statsRoutes.get('/', async (context) => {
  const db = currentDatabase()
  if (!db) return context.json({ error: 'database_unavailable', message: 'No database (or not answering yet)' }, 503)
  const query = context.req.query()
  const days = PERIODS.find((period) => String(period) === query.days) ?? 30
  const network = query.network && /^[a-z0-9-]{1,40}$/.test(query.network) ? query.network : null
  const user = await userOf(db, context)
  return context.json(await statsOverview(db, user.id, { days, network, timeZone: validTimeZone(query.tz) }))
})
