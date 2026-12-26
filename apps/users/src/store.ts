// Users and roles, with the rules about the data itself: there's always an enabled
// administrator, the default user stays one (it's who uses the app without a login), a role
// in use can't go, the administrator's role can't change. Every change writes its event in the
// same transaction (outbox.ts sends it).

import { ADMIN_ROLE, USER_ROLE } from '@social-apis/core'
import { type ResolvedUser, type User, type UserChange, type UserError } from '@social-apis/contracts'
import { and, asc, count, eq, isNull, ne, sql } from 'drizzle-orm'
import type { UsersDatabase } from './db'
import { users } from './schema'
import { createRoleStore, tell, type Db, type Tx } from './storeRoles'

// The columns a change sets: only what it says.
const userColumns = (change: UserChange) => ({
  ...(change.username ? { username: change.username } : {}),
  ...(change.name ? { name: change.name } : {}),
  ...(change.role ? { role: change.role } : {}),
  ...(change.disabled === undefined ? {} : { disabledAt: change.disabled ? new Date() : null }),
})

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

const findUser = async (id: string, on: Db) => {
  const [row] = await on.select().from(users).where(eq(users.id, id)).limit(1)
  return row ? toUser(row) : null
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

// The user every request is while there is no login: an administrator (created the first time).
const findDefaultUser = async (db: UsersDatabase): Promise<User> => {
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

// The users' preferences: each one's, as the web keeps them.
const settingsStore = (db: UsersDatabase) => {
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
  return { updateSettings, resetSettings }
}

export const createStore = (db: UsersDatabase) => {
  const defaultUser = () => findDefaultUser(db)
  const roleStore = createRoleStore(db)
  const { findRole } = roleStore
  // Why that change can't be made (null: it can): the rules above.
  const changeRefusal = async (tx: Tx, user: User, change: UserChange): Promise<UserError | null> => {
    const losesAdmin = (change.role && change.role !== ADMIN_ROLE) || change.disabled === true
    if (losesAdmin && user.is_default) return 'default_user'
    if (losesAdmin && user.role === ADMIN_ROLE && !(await otherAdmins(tx, user.id))) return 'last_admin'
    if (change.role && !(await findRole(change.role, tx))) return 'role_not_found'
    if (change.username && (await usernameTaken(tx, change.username, user.id))) return 'username_taken'
    return null
  }

  // Who a request is, with their role's name and what it allows (nothing while disabled).
  const resolve = async (id: string | null): Promise<ResolvedUser | null> => {
    const user = id ? await findUser(id, db) : await defaultUser()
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
      const refusal = await changeRefusal(tx, user, change)
      if (refusal) return refusal
      const [row] = await tx.update(users).set(userColumns(change)).where(eq(users.id, id)).returning()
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

  return {
    resolve,
    lookup,
    defaultUser,
    findUser: (id: string) => findUser(id, db),
    listUsers,
    createUser,
    updateUser,
    deleteUser,
    ...settingsStore(db),
    ...roleStore,
  }
}

export type Store = ReturnType<typeof createStore>
