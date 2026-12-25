// The roles: what each kind of user may do (the permissions are @social-apis/core's).
import { ADMIN_ROLE, allPermissions, USER_ROLE, withImplied, type Permission } from '@social-apis/core'
import { asc, count, eq, sql } from 'drizzle-orm'
import type { Database } from './client'
import { roles, users } from './schema'

export type RoleInfo = {
  id: string
  name: string
  description: string
  // What it allows; the administrator's is always every permission.
  permissions: Permission[]
  built_in: boolean
  // The administrator's can't change.
  locked: boolean
  created_at: string
  updated_at: string
}

// Why a change to the roles was refused.
export type RoleError = 'role_taken' | 'locked_role' | 'built_in_role' | 'role_in_use' | 'not_found'

const toRole = (row: typeof roles.$inferSelect): RoleInfo => ({
  id: row.id,
  name: row.name,
  description: row.description,
  permissions: row.id === ADMIN_ROLE ? allPermissions() : withImplied(row.permissions),
  built_in: row.builtIn,
  locked: row.id === ADMIN_ROLE,
  created_at: row.createdAt.toISOString(),
  updated_at: row.updatedAt.toISOString(),
})

// Built in first (the administrator, then the user), then by name.
export const listRoles = async (db: Database) => {
  const rows = await db
    .select()
    .from(roles)
    .orderBy(sql`${roles.id} <> ${ADMIN_ROLE}`, sql`${roles.id} <> ${USER_ROLE}`, asc(roles.name))
  return rows.map(toRole)
}

export const findRole = async (db: Database, id: string) => {
  const [row] = await db.select().from(roles).where(eq(roles.id, id)).limit(1)
  return row ? toRole(row) : null
}

// How many users each role has.
export const roleUsers = async (db: Database) => {
  const rows = await db.select({ role: users.role, total: count() }).from(users).groupBy(users.role)
  return Object.fromEntries(rows.map((row) => [row.role, row.total])) as Record<string, number>
}

// `permissions` must already be checked (isPermission); those they imply are added.
export const createRole = async (
  db: Database,
  { id, name, description = '', permissions }: { id: string; name: string; description?: string; permissions: string[] },
): Promise<RoleInfo | RoleError> => {
  const [row] = await db
    .insert(roles)
    .values({ id, name, description, permissions: withImplied(permissions) })
    .onConflictDoNothing()
    .returning()
  return row ? toRole(row) : 'role_taken'
}

export type RoleChange = { name?: string; description?: string; permissions?: string[] }

export const updateRole = async (db: Database, id: string, change: RoleChange): Promise<RoleInfo | RoleError> => {
  const role = await findRole(db, id)
  if (!role) return 'not_found'
  if (role.locked) return 'locked_role'
  const [row] = await db
    .update(roles)
    .set({
      ...(change.name === undefined ? {} : { name: change.name }),
      ...(change.description === undefined ? {} : { description: change.description }),
      ...(change.permissions === undefined ? {} : { permissions: withImplied(change.permissions) }),
      updatedAt: new Date(),
    })
    .where(eq(roles.id, id))
    .returning()
  return toRole(row)
}

// Only roles of their own, and nobody may have it (they're moved to another role first).
export const deleteRole = async (db: Database, id: string): Promise<true | RoleError> => {
  const role = await findRole(db, id)
  if (!role) return 'not_found'
  if (role.built_in) return 'built_in_role'
  if ((await roleUsers(db))[id]) return 'role_in_use'
  await db.delete(roles).where(eq(roles.id, id))
  return true
}
