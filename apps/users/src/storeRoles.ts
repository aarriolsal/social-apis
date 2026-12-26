// The roles: built in (the administrator's, with everything and unchangeable, and the user's)
// or made by an administrator; one in use can't go. And what users and roles share: the
// transaction type and the event written with each change.

import { ADMIN_ROLE, allPermissions, USER_ROLE, withImplied } from '@social-apis/core'
import { subjects, userEvent, type RoleChange, type RoleError, type RoleInfo, type UserEventKind } from '@social-apis/contracts'
import { asc, count, eq, sql } from 'drizzle-orm'
import type { UsersDatabase } from './db'
import { outbox, roles, users } from './schema'

export type Tx = Parameters<Parameters<UsersDatabase['transaction']>[0]>[0]
export type Db = UsersDatabase | Tx

// Written in the same transaction as the change (outbox.ts sends it).
export const tell = (tx: Tx, kind: UserEventKind, id: string) => {
  const event = userEvent(kind, id)
  return tx.insert(outbox).values({ subject: subjects.userEvent(kind), payload: event })
}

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

export const createRoleStore = (db: UsersDatabase) => {
  const findRole = async (id: string, on: Db = db) => {
    const [row] = await on.select().from(roles).where(eq(roles.id, id)).limit(1)
    return row ? toRole(row) : null
  }
  const roleUsers = async (on: Db = db): Promise<Record<string, number>> => {
    const rows = await on.select({ role: users.role, total: count() }).from(users).groupBy(users.role)
    return Object.fromEntries(rows.map((row) => [row.role, row.total]))
  }

  // Built in first (the administrator, then the user), then by name; with how many have each.
  const listRoles = async () => {
    const [rows, counts] = await Promise.all([
      db
        .select()
        .from(roles)
        .orderBy(sql`${roles.id} <> ${ADMIN_ROLE}`, sql`${roles.id} <> ${USER_ROLE}`, asc(roles.name)),
      roleUsers(),
    ])
    return rows.map((row) => ({ ...toRole(row), users: counts[row.id] ?? 0 }))
  }

  const createRole = async ({
    id,
    name,
    description = '',
    permissions,
  }: {
    id: string
    name: string
    description?: string
    permissions: string[]
  }): Promise<RoleInfo | RoleError> =>
    db.transaction(async (tx) => {
      const [row] = await tx
        .insert(roles)
        .values({ id, name, description, permissions: withImplied(permissions) })
        .onConflictDoNothing()
        .returning()
      if (!row) return 'role_taken'
      await tell(tx, 'role-changed', id)
      return toRole(row)
    })

  const updateRole = async (id: string, change: RoleChange): Promise<RoleInfo | RoleError> =>
    db.transaction(async (tx) => {
      const role = await findRole(id, tx)
      if (!role) return 'not_found'
      if (role.locked) return 'locked_role'
      const [row] = await tx
        .update(roles)
        .set({
          ...(change.name === undefined ? {} : { name: change.name }),
          ...(change.description === undefined ? {} : { description: change.description }),
          ...(change.permissions === undefined ? {} : { permissions: withImplied(change.permissions) }),
          updatedAt: new Date(),
        })
        .where(eq(roles.id, id))
        .returning()
      // Whoever has it may now do more or less.
      await tell(tx, 'role-changed', id)
      return toRole(row)
    })

  const deleteRole = async (id: string): Promise<true | RoleError> =>
    db.transaction(async (tx) => {
      const role = await findRole(id, tx)
      if (!role) return 'not_found'
      if (role.built_in) return 'built_in_role'
      if ((await roleUsers(tx))[id]) return 'role_in_use'
      await tx.delete(roles).where(eq(roles.id, id))
      await tell(tx, 'role-changed', id)
      return true
    })

  return { findRole, listRoles, createRole, updateRole, deleteRole }
}
