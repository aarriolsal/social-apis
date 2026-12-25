// Who makes each request, and what they may do: the user of the browser's session (an
// HttpOnly cookie the auth service gave at sign-in), with their role's permissions as the
// users service says. Only `currentUser` decides it; the routes ask here (access.ts says which
// permission each route needs). Without a bus (development without NATS) there are no users
// nor login: everything is the default user's.
//
// The background jobs (worker.ts) are the default user's, as they were before the login: their
// requests are made inside this process (`internalRequest`), so nothing from outside can be one.

import type { Context, MiddlewareHandler } from 'hono'
import { getCookie } from 'hono/cookie'
import { allows, opensAdministration, type Permission } from '@social-apis/core'
import { ServiceUnavailableError } from '@social-apis/core/server'
import { isSessionInfo, USERS_SERVICE, type ResolvedUser, type SessionInfo } from '@social-apis/contracts'
import type { Database } from '@social-apis/db'
import { askLogin, isRefusal, loginAvailable } from './login'
import { resolveUser, usersAvailable } from './users'

// The user with their role's name and what it allows (nothing while disabled, or while an
// administrator hasn't set up their second factor), and the session they came with.
export type CurrentUser = ResolvedUser & { permissions: Permission[]; session: SessionInfo | null }

export const SESSION_COOKIE = '__Host-session'
export const PENDING_COOKIE = '__Host-pending'

// Not signed in (no cookie, or one that's no good): a 401.
export class Unauthenticated extends Error {}

// Asked on every request: kept a moment, and forgotten at once when the users service says
// something changed (userEvents.ts) or the auth service says someone's sessions ended.
const KEEP_USER_MS = 5000
const KEEP_SESSION_MS = 30_000
// If the users or the auth service doesn't answer, the last answer still serves this long.
const STALE_MS = 10 * 60 * 1000
const users = new Map<string | null, { user: ResolvedUser; at: number }>()
const sessions = new Map<string, { session: SessionInfo; at: number }>()

const internal = new WeakSet<Request>()
// A request the gateway makes to itself (the background jobs), as the default user.
export const internalRequest = (url: string, signal?: AbortSignal) => {
  const request = new Request(url, { signal })
  internal.add(request)
  return request
}

const userById = async (id: string | null) => {
  const kept = users.get(id)
  if (kept && Date.now() - kept.at < KEEP_USER_MS) return kept.user
  try {
    const user = await resolveUser(id)
    if (!user) return null
    users.set(id, { user, at: Date.now() })
    return user
  } catch (error) {
    if (kept && Date.now() - kept.at < STALE_MS) return kept.user
    throw error
  }
}

const sessionOf = async (token: string) => {
  const kept = sessions.get(token)
  if (kept && Date.now() - kept.at < KEEP_SESSION_MS) return kept.session
  let session: Awaited<ReturnType<typeof askLogin<SessionInfo | null>>>
  try {
    session = await askLogin<SessionInfo | null>('session', { token }, (value) => value === null || isSessionInfo(value))
  } catch (error) {
    // The auth service not answering: what it said last still serves a while (while it's down
    // no session can be ended either; the ones it ended before were forgotten at once).
    if (error instanceof ServiceUnavailableError && kept && Date.now() - kept.at < STALE_MS) return kept.session
    throw error
  }
  if (!session || isRefusal(session)) {
    sessions.delete(token)
    return null
  }
  // Never many: the oldest go first.
  if (sessions.size > 10_000) sessions.delete(sessions.keys().next().value as string)
  sessions.set(token, { session, at: Date.now() })
  return session
}

// The cookie's session (null without one or with one that's no good).
export const requestSession = async (context: Context) => {
  const token = getCookie(context, SESSION_COOKIE)
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? sessionOf(token) : null
}

// What a paired extension's token may do: list the accounts and send a network's session.
const EXTENSION_ROUTES = [
  { method: 'GET', path: /^\/api\/accounts$/ },
  { method: 'POST', path: /^\/api\/accounts\/[^/]+\/session$/ },
]
const extensions = new Map<string, { owner: { id: string; user_id: string } | null; at: number }>()

// The user of an extension's token (Authorization: Bearer ext_…), only on its routes.
const extensionUser = async (context: Context) => {
  const token = /^Bearer (ext_[A-Za-z0-9_-]{43})$/.exec(context.req.header('authorization') ?? '')?.[1]
  if (!token || !EXTENSION_ROUTES.some((route) => route.method === context.req.method && route.path.test(context.req.path))) return null
  const kept = extensions.get(token)
  let owner = kept && Date.now() - kept.at < KEEP_SESSION_MS ? kept.owner : undefined
  if (owner === undefined) {
    const found = await askLogin<{ id: string; user_id: string } | null>(
      'extension',
      { token },
      (value) => value === null || typeof value === 'object',
    )
    owner = isRefusal(found) ? null : found
    if (extensions.size > 1000) extensions.clear()
    extensions.set(token, { owner, at: Date.now() })
  }
  return owner
}

export const currentUser = async (_db: Database | null, context: Context): Promise<CurrentUser> => {
  if (!loginAvailable() || internal.has(context.req.raw)) {
    const user = await userById(null)
    if (!user) throw new ServiceUnavailableError(USERS_SERVICE, 'The users service has no default user')
    return { ...user, permissions: user.permissions as Permission[], session: null }
  }
  const paired = await extensionUser(context)
  if (paired) {
    const user = await userById(paired.user_id)
    if (!user || user.disabled_at) throw new Unauthenticated()
    return { ...user, permissions: user.permissions as Permission[], session: null }
  }
  const session = await requestSession(context)
  if (!session) throw new Unauthenticated()
  const user = await userById(session.user_id)
  if (!user || user.disabled_at) throw new Unauthenticated()
  return { ...user, permissions: session.needs_totp ? [] : (user.permissions as Permission[]), session }
}

// Whose the request is, for what runs below (their accounts, the token to the networks'
// services): null without users (no database or no bus) or without a session, which the
// session guard then answers with a 401.
export const requestUserId = async (db: Database | null, context: Context) => {
  if (!db || !usersAvailable()) return null
  try {
    return (await currentUser(db, context)).id
  } catch (error) {
    if (error instanceof Unauthenticated) return null
    throw error
  }
}

// After a change to the users or the roles (a name, a role's permissions…).
export const forgetCurrentUser = () => users.clear()
// After the auth service ended someone's sessions.
export const forgetSessionsOf = (userId: string) => {
  for (const [token, kept] of sessions) if (kept.session.user_id === userId) sessions.delete(token)
  for (const [token, kept] of extensions) if (kept.owner?.user_id === userId) extensions.delete(token)
  users.delete(userId)
}
export const forgetSession = (token: string) => sessions.delete(token)

export type AuthEnv = { Variables: { user: CurrentUser; db: Database } }

const forbidden = (context: Context) => context.json({ error: 'forbidden', message: 'Your role does not allow this' }, 403)
export const unauthenticated = (context: Context) => context.json({ error: 'unauthenticated', message: 'Sign in first' }, 401)

// What anyone may ask without a session: the sign-in itself and whether the gateway is up.
const PUBLIC = [/^\/api\/health$/, /^\/api\/auth(\/|$)/]

// Before anything else under /api: 401 without a session; an administrator who hasn't set up
// their second factor may only see who they are and set it up (403 `totp_required`).
export const sessionGuard: MiddlewareHandler = async (context, next) => {
  if (!loginAvailable() || PUBLIC.some((path) => path.test(context.req.path))) return next()
  let user: CurrentUser
  try {
    user = await currentUser(null, context)
  } catch (error) {
    if (error instanceof Unauthenticated) return unauthenticated(context)
    throw error
  }
  if (user.session?.needs_totp && context.req.path !== '/api/me')
    return context.json({ error: 'totp_required', message: 'Set up your second factor first' }, 403)
  await next()
}

// What needs having proved who one is again within the last 10 minutes (password, and code if
// they have a second factor): deleting in the database, changing roles or someone's role,
// giving someone a password link, taking their second factor, deleting a user.
export const REAUTH_MS = 10 * 60_000
const DANGEROUS: { method: string; path: RegExp; when?: (body: Record<string, unknown> | null) => boolean }[] = [
  { method: 'POST', path: /^\/api\/admin\/database\/(tables\/[^/]+\/empty|purge|content|reset|media\/empty)$/ },
  { method: 'DELETE', path: /^\/api\/admin\/database\/backups\/[^/]+$/ },
  { method: 'POST', path: /^\/api\/admin\/roles$/ },
  { method: 'PATCH', path: /^\/api\/admin\/roles\/[^/]+$/ },
  { method: 'DELETE', path: /^\/api\/admin\/roles\/[^/]+$/ },
  { method: 'POST', path: /^\/api\/admin\/users$/, when: (body) => typeof body?.role === 'string' && body.role !== 'user' },
  { method: 'PATCH', path: /^\/api\/admin\/users\/[^/]+$/, when: (body) => body !== null && 'role' in body },
  { method: 'DELETE', path: /^\/api\/admin\/users\/[^/]+$/ },
  { method: 'POST', path: /^\/api\/admin\/users\/[^/]+\/(reset-link|remove-totp)$/ },
]

export const isDangerous = async (context: Context) => {
  const rule = DANGEROUS.find((each) => each.method === context.req.method && each.path.test(context.req.path))
  if (!rule) return false
  if (!rule.when) return true
  // Read once; Hono keeps it for the route.
  const body = (await context.req.json().catch(() => null)) as Record<string, unknown> | null
  return rule.when(body)
}

// 403 `reauth_required` for something dangerous without having proved who one is lately (the
// web asks for the password, and code, and sends it again).
export const reauthGuard: MiddlewareHandler = async (context, next) => {
  if (!loginAvailable() || internal.has(context.req.raw) || !(await isDangerous(context))) return next()
  const session = await requestSession(context)
  const at = session?.reauth_at ? new Date(session.reauth_at).getTime() : 0
  if (Date.now() - at > REAUTH_MS)
    return context.json({ error: 'reauth_required', message: 'Confirm it is you: your password (and code) again' }, 403)
  await next()
}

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
    let user: CurrentUser
    try {
      user = await currentUser(db, context)
    } catch (error) {
      if (error instanceof Unauthenticated) return unauthenticated(context)
      throw error
    }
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
