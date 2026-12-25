// Who makes each request, and what they may do. There is no login yet (on purpose, see
// CLAUDE.md): every request is the default user's, an administrator. A login only has to
// change `currentUser` (the session's user instead); the routes already ask here who it is
// and what their role allows (access.ts says which permission each route needs).

import type { Context, MiddlewareHandler } from 'hono'
import { allows, opensAdministration, type Permission } from '@social-apis/core'
import { ServiceUnavailableError } from '@social-apis/core/server'
import { USERS_SERVICE, type ResolvedUser } from '@social-apis/contracts'
import type { Database } from '@social-apis/db'
import { resolveUser, usersAvailable } from './users'

// The user with their role's name and what it allows (nothing while disabled), as the users
// service says.
export type CurrentUser = ResolvedUser & { permissions: Permission[] }

// Asked on every request (also to pass it on to the networks' services): kept a moment, and
// forgotten at once when the users service says something changed (userEvents.ts).
const KEEP_MS = 5000
// If the users service doesn't answer, the last answer still serves this long.
const STALE_MS = 10 * 60 * 1000
let kept: { user: CurrentUser; at: number } | null = null

export const currentUser = async (_db: Database, _context: Context): Promise<CurrentUser> => {
  if (kept && Date.now() - kept.at < KEEP_MS) return kept.user
  try {
    const user = (await resolveUser(null)) as CurrentUser | null
    if (!user) throw new ServiceUnavailableError(USERS_SERVICE, 'The users service has no default user')
    kept = { user, at: Date.now() }
    return user
  } catch (error) {
    if (kept && Date.now() - kept.at < STALE_MS) return kept.user
    throw error
  }
}

// After a change to the users or the roles (the default one's name, a role's permissions…).
export const forgetCurrentUser = () => {
  kept = null
}

export type AuthEnv = { Variables: { user: CurrentUser; db: Database } }

const forbidden = (context: Context) => context.json({ error: 'forbidden', message: 'Your role does not allow this' }, 403)

// Routes that need the database and some permission: 503 without a database, 403 for someone
// whose role doesn't allow any of `permissions` (with none: any administration permission).
// The user is kept in the context (`context.get('user')`, `context.get('db')`).
export const requirePermission =
  (database: () => Database | null, ...permissions: Permission[]): MiddlewareHandler<AuthEnv> =>
  async (context, next) => {
    const db = database()
    if (!db) return context.json({ error: 'database_unavailable', message: 'The database is not answering yet' }, 503)
    if (!usersAvailable())
      return context.json({ error: 'service_unavailable', service: USERS_SERVICE, message: 'There are no users here (no bus)' }, 503)
    const user = await currentUser(db, context)
    const allowed = permissions.length
      ? permissions.some((permission) => allows(user.permissions, permission))
      : opensAdministration(user.permissions)
    if (!allowed) return forbidden(context)
    context.set('user', user)
    context.set('db', db)
    await next()
  }

// Inside routes that already have the user: 403 unless their role allows `permission`.
export const can = (context: Context<AuthEnv>, permission: Permission) => allows(context.get('user').permissions, permission)
export const refuse = forbidden
