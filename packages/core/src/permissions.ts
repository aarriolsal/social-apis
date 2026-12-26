// What a role lets its users do. One list for the server (which checks it, apps/api/src/access.ts)
// and the web (which hides what can't be used): a permission is only ever named here.
//
// The networks' are one per network (`network.<id>`), plus `network.*` for all of them, also
// those added later. The rest are fixed. Some imply others (deleting needs seeing): a role
// always has those too (`withImplied`).

export type PermissionGroup = 'app' | 'admin'

export type PermissionInfo = { id: string; group: PermissionGroup; implies?: string[] }

export const ALL_NETWORKS_PERMISSION = 'network.*'
export const networkPermission = (network: string): `network.${string}` => `network.${network}`

export const PERMISSIONS = [
  // Using the app.
  { id: 'archive.view', group: 'app' },
  { id: 'stats.view', group: 'app' },
  { id: 'collect.view', group: 'app' },
  { id: 'collect.manage', group: 'app', implies: ['collect.view'] },
  { id: 'explorer.view', group: 'app' },
  { id: 'accounts.connect', group: 'app' },
  // The administration: each one a tab of it, and the database's deletions apart.
  { id: 'admin.overview', group: 'admin' },
  { id: 'admin.networks', group: 'admin' },
  { id: 'admin.collection', group: 'admin', implies: ['collect.view'] },
  { id: 'admin.database', group: 'admin' },
  { id: 'admin.database.destructive', group: 'admin', implies: ['admin.database'] },
  { id: 'admin.users', group: 'admin' },
  { id: 'admin.roles', group: 'admin' },
  { id: 'admin.audit', group: 'admin' },
] as const satisfies readonly PermissionInfo[]

export type FixedPermission = (typeof PERMISSIONS)[number]['id']
export type Permission = FixedPermission | `network.${string}`

const FIXED = new Map<string, PermissionInfo>(PERMISSIONS.map((permission) => [permission.id, permission]))

// The built-in roles: the administrator always has everything (it can't be changed, so there's
// always someone who can manage the rest); the user one is what a new user gets.
export const ADMIN_ROLE = 'admin'
export const USER_ROLE = 'user'
export const DEFAULT_USER_PERMISSIONS: Permission[] = [
  ALL_NETWORKS_PERMISSION,
  'archive.view',
  'stats.view',
  'collect.view',
  'collect.manage',
  'explorer.view',
  'accounts.connect',
]

// What a role id can be: lowercase letters, digits and hyphens.
export const ROLE_ID = /^[a-z0-9][a-z0-9-]{1,31}$/

// Whether it names a permission (`networks`: the networks that exist, for `network.<id>`).
export const isPermission = (value: unknown, networks: readonly string[]): value is Permission =>
  typeof value === 'string' &&
  (FIXED.has(value) || value === ALL_NETWORKS_PERMISSION || networks.some((network) => value === networkPermission(network)))

// A name of the catalog or of a network's permission (whichever networks exist): what a role
// stored may say. Anything else is no permission at all.
const isPermissionName = (value: string): value is Permission => FIXED.has(value) || value.startsWith('network.')

// The permissions a role names, as permissions (what it couldn't be is left out).
export const asPermissions = (names: readonly string[]): Permission[] => names.filter(isPermissionName)

// The permissions with those they imply, without repeats, in the catalog's order.
export const withImplied = (permissions: readonly string[]): Permission[] => {
  const all = new Set<string>(permissions)
  for (const id of permissions) for (const implied of FIXED.get(id)?.implies ?? []) all.add(implied)
  const order = (id: string) => (id.startsWith('network.') ? -1 : PERMISSIONS.findIndex((permission) => permission.id === id))
  return [...all].filter(isPermissionName).sort((a, b) => order(a) - order(b) || a.localeCompare(b))
}

// Every permission there is (what the administrator role has).
export const allPermissions = (): Permission[] => [ALL_NETWORKS_PERMISSION, ...PERMISSIONS.map((permission) => permission.id)]

// Whether some permissions allow `permission` (`network.*` allows every network).
export const allows = (permissions: readonly string[], permission: Permission) =>
  permissions.includes(permission) || (permission.startsWith('network.') && permissions.includes(ALL_NETWORKS_PERMISSION))

// Whether they open the administration (any of its permissions).
export const opensAdministration = (permissions: readonly string[]) => permissions.some((permission) => permission.startsWith('admin.'))
