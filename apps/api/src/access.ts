// Who may use each route: the permission (of @social-apis/core) each part of the API needs,
// all in this one table, checked before any route runs (`accessGuard`). What isn't here is
// open to everyone using the app: their own profile, preferences, follows and history, the
// app's config and its health.
//
// A rule answers the permissions that allow a request (any of them is enough), or nothing
// when it doesn't apply. The first rule that applies decides.

import type { Context, Next } from 'hono'
import {
  ADMIN_ROLE,
  ALL_NETWORKS_PERMISSION,
  allows,
  isPermission,
  networkPermission,
  type Permission,
  PERMISSIONS,
} from '@social-apis/core'
import type { Database } from '@social-apis/db'
import { currentUser } from './auth'
import { usersAvailable } from './users'
import { appServices } from './registry'

export type AccessRequest = { method: string; path: string; query: URLSearchParams }
type Rule = { name: string; allow: (request: AccessRequest, networks: readonly string[]) => Permission[] | undefined }

const ADMINISTRATION = PERMISSIONS.filter((permission) => permission.group === 'admin').map((permission) => permission.id)
const reads = (request: AccessRequest) => request.method === 'GET' || request.method === 'HEAD'
const under = (request: AccessRequest, prefix: string) => request.path === prefix || request.path.startsWith(`${prefix}/`)
const segments = (request: AccessRequest) => request.path.split('/').slice(2) // after /api

export const RULES: Rule[] = [
  // ---------------------------------------------------------------- the administration
  { name: 'admin overview', allow: (request) => (request.path === '/api/admin/overview' ? ['admin.overview'] : undefined) },
  { name: 'admin networks', allow: (request) => (under(request, '/api/admin/networks') ? ['admin.networks'] : undefined) },
  {
    name: 'admin database: deletions',
    allow: (request) =>
      /^\/api\/admin\/database\/(tables\/[^/]+\/empty|purge|content|reset|media\/empty)$/.test(request.path) ||
      (request.method === 'DELETE' && request.path.startsWith('/api/admin/database/backups/'))
        ? ['admin.database.destructive']
        : undefined,
  },
  { name: 'admin database', allow: (request) => (under(request, '/api/admin/database') ? ['admin.database'] : undefined) },
  // Choosing a user's role needs the list of roles.
  {
    name: 'admin roles',
    allow: (request) =>
      under(request, '/api/admin/roles') ? (reads(request) ? ['admin.roles', 'admin.users'] : ['admin.roles']) : undefined,
  },
  { name: 'admin users', allow: (request) => (under(request, '/api/admin/users') ? ['admin.users'] : undefined) },
  { name: 'admin audit', allow: (request) => (under(request, '/api/admin/audit') ? ['admin.audit'] : undefined) },
  // Anything else of it (none today): whoever may enter it.
  { name: 'admin', allow: (request) => (under(request, '/api/admin') ? ADMINISTRATION : undefined) },

  // ---------------------------------------------------------------- the app's pages
  { name: 'statistics', allow: (request) => (under(request, '/api/stats') ? ['stats.view'] : undefined) },
  {
    name: 'collection settings',
    allow: (request) => (request.path === '/api/jobs/settings' && !reads(request) ? ['admin.collection'] : undefined),
  },
  {
    name: 'collection',
    allow: (request) => (under(request, '/api/jobs') ? (reads(request) ? ['collect.view'] : ['collect.manage']) : undefined),
  },
  // What was kept: the archive and the collection see all of it; a network's pages, theirs
  // (a profile's kept posts, TikTok's trends and stories).
  {
    name: 'kept content of a network',
    allow: (request, networks) => {
      if (!under(request, '/api/content')) return undefined
      const [, what, network] = segments(request)
      const of =
        what === 'profiles' && network ? network : request.path.startsWith('/api/content/search') ? request.query.get('network') : null
      return of && networks.includes(of) ? [networkPermission(of), 'archive.view', 'collect.view'] : undefined
    },
  },
  {
    name: 'kept content',
    allow: (request) =>
      under(request, '/api/content')
        ? request.path.startsWith('/api/content/search')
          ? ['archive.view', 'collect.view']
          : ['archive.view']
        : undefined,
  },
  // Connecting, checking or removing a network's account (listing them is everyone's).
  {
    name: 'accounts',
    allow: (request) => (request.path.startsWith('/api/accounts/') && !reads(request) ? ['accounts.connect'] : undefined),
  },
  // A network's photos and videos as files: whoever may use a network.
  {
    name: 'downloads',
    allow: (request, networks) =>
      under(request, '/api/download') ? [ALL_NETWORKS_PERMISSION, ...networks.map(networkPermission)] : undefined,
  },
  // ---------------------------------------------------------------- the networks
  {
    name: 'network',
    allow: (request, networks) => {
      const [network] = segments(request)
      return network && networks.includes(network) ? [networkPermission(network)] : undefined
    },
  },
  // The app's own services (registry.ts): the permission each says its routes need, or anyone
  // signed in if none.
  {
    name: 'app services',
    allow: (request, networks) => {
      const found = appServices()?.find(segments(request)[0] ?? '')
      if (!found?.permission) return undefined
      // A permission the catalog doesn't know: nobody holds it, so nobody passes.
      return isPermission(found.permission, networks) ? [found.permission] : []
    },
  },
]

// The permissions that allow a request, or `null` if it's open to everyone.
export const requiredPermissions = (request: AccessRequest, networks: readonly string[]): Permission[] | null => {
  for (const rule of RULES) {
    const allowed = rule.allow(request, networks)
    if (allowed) return allowed
  }
  return null
}

export const mayAccess = (permissions: readonly string[], request: AccessRequest, networks: readonly string[]) => {
  const required = requiredPermissions(request, networks)
  return !required || required.some((permission) => allows(permissions, permission))
}

// Before every route of the API: 403 when the user's role doesn't allow it. Without a
// database or without the users service (no bus: development) there are no users nor roles:
// everything is open, as the app was before them.
export const accessGuard = (networks: readonly string[], database: () => Database | null) => async (context: Context, next: Next) => {
  const db = database()
  if (!db || !usersAvailable()) return next()
  const url = new URL(context.req.url)
  const request = { method: context.req.method, path: context.req.path, query: url.searchParams }
  if (!requiredPermissions(request, networks)) return next()
  const user = await currentUser(db, context)
  if (mayAccess(user.permissions, request, networks)) return next()
  return context.json({ error: 'forbidden', message: 'Your role does not allow this' }, 403)
}

// ---------------------------------------------------------------- not giving oneself more

type Actor = { id: string; role: string }

// Whether `actor` may create or change `target` (null: a new user) with `role`: only an
// administrator gives or takes the administrator role, or changes their own role. So whoever
// manages users without being one can't make themselves more than they are.
export const mayChangeUser = (actor: Actor, target: Actor | null, role?: string) => {
  if (actor.role === ADMIN_ROLE) return true
  if (target?.role === ADMIN_ROLE || role === ADMIN_ROLE) return false
  return !(role && target?.id === actor.id)
}

// Whether `actor` may change or delete the role `roleId`: not their own (unless an
// administrator), so managing roles doesn't widen what they themselves may do.
export const mayChangeRole = (actor: Actor, roleId: string) => actor.role === ADMIN_ROLE || actor.role !== roleId
