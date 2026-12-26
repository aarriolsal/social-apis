// Users and roles, with the rules about the data itself: there's always an enabled
// administrator, the default user stays one (it's who uses the app without a login), a role
// in use can't go, the administrator's role can't change. Every change writes its event in the
// same transaction (outbox.ts sends it).

import { ADMIN_ROLE, allPermissions, USER_ROLE, withImplied } from '@social-apis/core'
import {
  subjects,
  userEvent,
  type ResolvedUser,
  type RoleChange,
  type RoleError,
  type RoleInfo,
  type User,
  type UserChange,
  type UserError,
  type UserEventKind,
} from '@social-apis/contracts'
import { and, asc, count, eq, isNull, ne, sql } from 'drizzle-orm'
import type { UsersDatabase } from './db'
import { outbox, roles, users } from './schema'

type Tx = Parameters<Parameters<UsersDatabase['transaction']>[0]>[0]
type Db = UsersDatabase | Tx

const toUser = (row: typeof users.$inferSelect): User => ({
  id: row.id,
  username: row.username,
  name: row.name,
  role: row.role,
  is_default: row.isDefault,
  disabled_at: row.disabledAt?.toISOString() ?? null,
  created_at: row.createdAt.toISOString(),
  settings: row.settings,
})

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

const tell = (tx: Tx, kind: UserEventKind, id: string) => {
  const event = userEvent(kind, id)
  return tx.insert(outbox).values({ subject: subjects.userEvent(kind), payload: event })
}

export const createStore = (db: UsersDatabase) => {
  const findUser = async (id: string, on: Db = db) => {
    const [row] = await on.select().from(users).where(eq(users.id, id)).limit(1)
    return row ? toUser(row) : null
  }
  const findRole = async (id: string, on: Db = db) => {
    const [row] = await on.select().from(roles).where(eq(roles.id, id)).limit(1)
    return row ? toRole(row) : null
  }
  const usernameTaken = async (on: Db, username: string, except?: string) =>
    Boolean(
      (
        await on
          .select({ id: users.id })
          .from(users)
          .where(and(sql`lower(${users.username}) = lower(${username})`, except ? ne(users.id, except) : undefined))
          .limit(1)
      )[0],
    )
  // Enabled administrators but `except`: there must always be one.
  const otherAdmins = async (on: Db, except: string) =>
    (
      await on
        .select({ total: count() })
        .from(users)
        .where(and(eq(users.role, ADMIN_ROLE), isNull(users.disabledAt), ne(users.id, except)))
    )[0].total
  const roleUsers = async (on: Db = db) => {
    const rows = await on.select({ role: users.role, total: count() }).from(users).groupBy(users.role)
    return Object.fromEntries(rows.map((row) => [row.role, row.total])) as Record<string, number>
  }

  // The user every request is while there is no login: an administrator (created the first time).
  const defaultUser = async (): Promise<User> => {
    const [row] = await db.select().from(users).where(eq(users.isDefault, true)).limit(1)
    if (row) return toUser(row)
    return db.transaction(async (tx) => {
      // Locked so two first requests don't both make one.
      await tx.execute(sql`LOCK TABLE ${users} IN SHARE ROW EXCLUSIVE MODE`)
      const [again] = await tx.select().from(users).where(eq(users.isDefault, true)).limit(1)
      if (again) return toUser(again)
      const username = (await usernameTaken(tx, 'admin')) ? `admin-${Date.now().toString(36)}` : 'admin'
      const [created] = await tx.insert(users).values({ username, name: 'Admin', role: ADMIN_ROLE, isDefault: true }).returning()
      await tell(tx, 'user-created', created.id)
      return toUser(created)
    })
  }

  // Who a request is, with their role's name and what it allows (nothing while disabled).
  const resolve = async (id: string | null): Promise<ResolvedUser | null> => {
    const user = id ? await findUser(id) : await defaultUser()
    if (!user) return null
    const role = await findRole(user.role)
    return { ...user, role_name: role?.name ?? user.role, permissions: user.disabled_at ? [] : (role?.permissions ?? []) }
  }

  // By username, ignoring case (to sign in).
  const lookup = async (username: string) => {
    const [row] = await db
      .select()
      .from(users)
      .where(sql`lower(${users.username}) = lower(${username})`)
      .limit(1)
    return row ? toUser(row) : null
  }

  const listUsers = async () => (await db.select().from(users).orderBy(asc(users.createdAt))).map(toUser)

  const createUser = async ({
    username,
    name,
    role = USER_ROLE,
  }: {
    username: string
    name: string
    role?: string
  }): Promise<User | UserError> =>
    db.transaction(async (tx) => {
      if (await usernameTaken(tx, username)) return 'username_taken'
      if (!(await findRole(role, tx))) return 'role_not_found'
      const [row] = await tx.insert(users).values({ username, name, role }).returning()
      await tell(tx, 'user-created', row.id)
      return toUser(row)
    })

  const updateUser = async (id: string, change: UserChange): Promise<User | UserError> =>
    db.transaction(async (tx) => {
      // The row locked: two changes at once can't both leave no administrator.
      await tx.execute(sql`SELECT 1 FROM ${users} WHERE ${users.role} = ${ADMIN_ROLE} FOR UPDATE`)
      const user = await findUser(id, tx)
      if (!user) return 'not_found'
      const losesAdmin = (change.role && change.role !== ADMIN_ROLE) || change.disabled === true
      if (losesAdmin && user.is_default) return 'default_user'
      if (losesAdmin && user.role === ADMIN_ROLE && !(await otherAdmins(tx, id))) return 'last_admin'
      if (change.role && !(await findRole(change.role, tx))) return 'role_not_found'
      if (change.username && (await usernameTaken(tx, change.username, id))) return 'username_taken'
      const [row] = await tx
        .update(users)
        .set({
          ...(change.username ? { username: change.username } : {}),
          ...(change.name ? { name: change.name } : {}),
          ...(change.role ? { role: change.role } : {}),
          ...(change.disabled === undefined ? {} : { disabledAt: change.disabled ? new Date() : null }),
        })
        .where(eq(users.id, id))
        .returning()
      await tell(tx, 'user-updated', id)
      return toUser(row)
    })

  // Everything else of theirs (what they follow, their history, their accounts) goes when the
  // others get the event.
  const deleteUser = async (id: string): Promise<true | UserError> =>
    db.transaction(async (tx) => {
      await tx.execute(sql`SELECT 1 FROM ${users} WHERE ${users.role} = ${ADMIN_ROLE} FOR UPDATE`)
      const user = await findUser(id, tx)
      if (!user) return 'not_found'
      if (user.is_default) return 'default_user'
      if (user.role === ADMIN_ROLE && !user.disabled_at && !(await otherAdmins(tx, id))) return 'last_admin'
      await tx.delete(users).where(eq(users.id, id))
      await tell(tx, 'user-deleted', id)
      return true
    })

  // Changes some of the user's preferences (a `null` removes one) and returns them all.
  const updateSettings = async (id: string, change: Record<string, unknown>) => {
    const [row] = await db
      .update(users)
      // Onto an object whatever was there: `||` with anything else makes a list.
      .set({
        settings: sql`jsonb_strip_nulls(CASE WHEN jsonb_typeof(${users.settings}) = 'object' THEN ${users.settings} ELSE '{}'::jsonb END || ${JSON.stringify(change)}::text::jsonb)`,
      })
      .where(eq(users.id, id))
      .returning({ settings: users.settings })
    return row?.settings ?? null
  }

  // Everyone's preferences back to nothing (resetting the database).
  const resetSettings = async (): Promise<true> => {
    await db.update(users).set({ settings: {} })
    return true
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

  return {
    resolve,
    lookup,
    defaultUser,
    findUser: (id: string) => findUser(id),
    findRole: (id: string) => findRole(id),
    listUsers,
    createUser,
    updateUser,
    deleteUser,
    updateSettings,
    resetSettings,
    listRoles,
    createRole,
    updateRole,
    deleteRole,
  }
}

export type Store = ReturnType<typeof createStore>
