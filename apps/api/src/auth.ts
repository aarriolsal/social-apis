// Who makes each request, and what they may do. There is no login yet (on purpose, see
// CLAUDE.md): every request is the default user's, an administrator. A login only has to
// change `currentUser` (the session's user instead); the routes already ask here who it is,
// and the administration's routes already need `requireAdmin`.

import type { Context, MiddlewareHandler } from 'hono'
import { defaultUser, type Database, type User } from '@social-apis/db'

// Asked on every request (also to pass it on to the networks' services): kept a moment.
const KEEP_MS = 5000
let kept: { user: User; at: number } | null = null

export const currentUser = async (db: Database, _context: Context): Promise<User> => {
  if (kept && Date.now() - kept.at < KEEP_MS) return kept.user
  const user = await defaultUser(db)
  kept = { user, at: Date.now() }
  return user
}

// After a change to the users (the default one's name, for instance).
export const forgetCurrentUser = () => {
  kept = null
}

// The administration's routes: 503 without a database, 403 for someone who isn't an
// enabled administrator. The user is kept in the context (`context.get('user')`).
export const requireAdmin =
  (database: () => Database | null): MiddlewareHandler<{ Variables: { user: User; db: Database } }> =>
  async (context, next) => {
    const db = database()
    if (!db) return context.json({ error: 'database_unavailable', message: 'The database is not answering yet' }, 503)
    const user = await currentUser(db, context)
    if (user.role !== 'admin' || user.disabled_at)
      return context.json({ error: 'forbidden', message: 'Only administrators can do this' }, 403)
    context.set('user', user)
    context.set('db', db)
    await next()
  }
