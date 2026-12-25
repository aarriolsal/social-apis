import { eq, sql } from 'drizzle-orm'
import type { Database } from './client'
import { users } from './schema'

export type User = { id: string; name: string; is_default: boolean; settings: Record<string, unknown> }

const toUser = (row: typeof users.$inferSelect): User => ({ id: row.id, name: row.name, is_default: row.isDefault, settings: row.settings })

// The user everything belongs to while there is no login (created the first time).
export const defaultUser = async (db: Database): Promise<User> => {
  await db
    .insert(users)
    .values({ name: 'Yo', isDefault: true })
    .onConflictDoNothing({ target: users.isDefault, where: sql`${users.isDefault}` })
  const [row] = await db.select().from(users).where(eq(users.isDefault, true)).limit(1)
  return toUser(row)
}

export const listUsers = async (db: Database) => (await db.select().from(users).orderBy(users.createdAt)).map(toUser)

export const findUser = async (db: Database, id: string) => {
  const [row] = await db.select().from(users).where(eq(users.id, id)).limit(1)
  return row ? toUser(row) : null
}

export const createUser = async (db: Database, name: string) => {
  const [row] = await db.insert(users).values({ name }).returning()
  return toUser(row)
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
