import { ADMIN_ROLE, USER_ROLE } from '@social-apis/core'
import { and, asc, count, eq, isNull, ne, sql } from 'drizzle-orm'
import type { Database } from './client'
import { roles, follows, users, visits } from './schema'

// A role's id (roles.ts): 'admin', 'user' or one of the administrators'.
export type Role = string

export type User = {
  id: string
  username: string
  name: string
  role: Role
  is_default: boolean
  disabled_at: string | null
  created_at: string
  settings: Record<string, unknown>
}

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

// Letters, digits, dots, hyphens and underscores: what a login will accept.
export const USERNAME = /^[a-z0-9._-]{2,32}$/i

// The user every request is while there is no login: an administrator (created the first time).
export const defaultUser = async (db: Database): Promise<User> => {
  await db.insert(users).values({ username: 'admin', name: 'Admin', role: ADMIN_ROLE, isDefault: true }).onConflictDoNothing()
  const [row] = await db.select().from(users).where(eq(users.isDefault, true)).limit(1)
  if (row) return toUser(row)
  // Someone else already is @admin.
  const [created] = await db
    .insert(users)
    .values({ username: `admin-${Date.now().toString(36)}`, name: 'Admin', role: ADMIN_ROLE, isDefault: true })
    .returning()
  return toUser(created)
}

export const listUsers = async (db: Database) => (await db.select().from(users).orderBy(asc(users.createdAt))).map(toUser)

export const findUser = async (db: Database, id: string) => {
  const [row] = await db.select().from(users).where(eq(users.id, id)).limit(1)
  return row ? toUser(row) : null
}

// How much each user has (for the administration's list).
export const userTotals = async (db: Database) => {
  const [followed, visited] = await Promise.all([
    db.select({ userId: follows.userId, total: count() }).from(follows).groupBy(follows.userId),
    db.select({ userId: visits.userId, total: count() }).from(visits).groupBy(visits.userId),
  ])
  const totals: Record<string, { follows: number; visits: number }> = {}
  for (const row of followed) totals[row.userId] = { follows: row.total, visits: 0 }
  for (const row of visited) totals[row.userId] = { follows: totals[row.userId]?.follows ?? 0, visits: row.total }
  return totals
}

// Why a change to the users was refused.
export type UserError = 'username_taken' | 'last_admin' | 'default_user' | 'role_not_found' | 'not_found'

const roleExists = async (db: Database, id: string) =>
  Boolean((await db.select({ id: roles.id }).from(roles).where(eq(roles.id, id)).limit(1))[0])

const usernameTaken = async (db: Database, username: string, except?: string) => {
  const [row] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(sql`lower(${users.username}) = lower(${username})`, except ? ne(users.id, except) : undefined))
    .limit(1)
  return Boolean(row)
}

// Administrators that can use the app, but `except`: there must always be one.
const otherAdmins = async (db: Database, except: string) => {
  const [row] = await db
    .select({ total: count() })
    .from(users)
    .where(and(eq(users.role, ADMIN_ROLE), isNull(users.disabledAt), ne(users.id, except)))
  return row.total
}

export const createUser = async (
  db: Database,
  { username, name, role = USER_ROLE }: { username: string; name: string; role?: Role },
): Promise<User | UserError> => {
  if (await usernameTaken(db, username)) return 'username_taken'
  if (!(await roleExists(db, role))) return 'role_not_found'
  const [row] = await db.insert(users).values({ username, name, role }).returning()
  return toUser(row)
}

export type UserChange = { username?: string; name?: string; role?: Role; disabled?: boolean }

// The default user stays an enabled administrator (it's who uses the app without a login),
// and the last administrator can't stop being one.
export const updateUser = async (db: Database, id: string, change: UserChange): Promise<User | UserError> => {
  const user = await findUser(db, id)
  if (!user) return 'not_found'
  const losesAdmin = (change.role && change.role !== ADMIN_ROLE) || change.disabled === true
  if (losesAdmin && user.is_default) return 'default_user'
  if (losesAdmin && user.role === ADMIN_ROLE && !(await otherAdmins(db, id))) return 'last_admin'
  if (change.role && !(await roleExists(db, change.role))) return 'role_not_found'
  if (change.username && (await usernameTaken(db, change.username, id))) return 'username_taken'
  const [row] = await db
    .update(users)
    .set({
      ...(change.username ? { username: change.username } : {}),
      ...(change.name ? { name: change.name } : {}),
      ...(change.role ? { role: change.role } : {}),
      ...(change.disabled === undefined ? {} : { disabledAt: change.disabled ? new Date() : null }),
    })
    .where(eq(users.id, id))
    .returning()
  return toUser(row)
}

// Removes the user and everything personal of theirs (what they follow, their history).
export const deleteUser = async (db: Database, id: string): Promise<true | UserError> => {
  const user = await findUser(db, id)
  if (!user) return 'not_found'
  if (user.is_default) return 'default_user'
  if (user.role === ADMIN_ROLE && !user.disabled_at && !(await otherAdmins(db, id))) return 'last_admin'
  await db.delete(users).where(eq(users.id, id))
  return true
}

// Changes some of the user's preferences (a `null` removes one) and returns them all.
export const updateUserSettings = async (db: Database, id: string, change: Record<string, unknown>) => {
  const [row] = await db
    .update(users)
    .set({ settings: sql`jsonb_strip_nulls(${users.settings} || ${JSON.stringify(change)}::text::jsonb)` })
    .where(eq(users.id, id))
    .returning({ settings: users.settings })
  return row?.settings ?? null
}
