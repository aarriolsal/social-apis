// Brings the users and roles from the main database (where they were before this service) to
// the users service's own, keeping their ids (what they follow, their history and their
// accounts are kept by id). Run once, before the service starts the first time:
//
//   docker compose run --rm -v <main password>:/run/secrets/main_db_password:ro users \
//     bun run apps/users/src/import.ts
//
// LEGACY_DATABASE_URL (default postgres://social_apis@db:5432/social_apis) and
// LEGACY_DATABASE_PASSWORD_FILE (default /run/secrets/main_db_password) say where they are; it
// reads `legacy_users`/`legacy_roles` (as the main database's migration 0011 leaves them) or,
// before it, `users`/`roles`. Safe to run again: what's already here is left as it is. It
// refuses to mix in users of another origin.

import { SQL } from 'bun'
import { sql } from 'drizzle-orm'
import { openUsersDatabase, readPassword } from './db'
import { roles, users } from './schema'

type LegacyRole = {
  id: string
  name: string
  description: string
  permissions: string[]
  built_in: boolean
  created_at: Date
  updated_at: Date
}
type LegacyUser = {
  id: string
  username: string
  name: string
  role: string
  is_default: boolean
  disabled_at: Date | null
  settings: Record<string, unknown> | string
  created_at: Date
}

const SCHEMA = /^[a-z_][a-z0-9_]{0,62}$/

// Preferences as an object: the old table may give them as JSON text, even text inside text.
const asObject = (value: unknown): Record<string, unknown> => {
  let current = value
  for (let i = 0; i < 3 && typeof current === 'string'; i++) {
    try {
      current = JSON.parse(current)
    } catch {
      return {}
    }
  }
  return typeof current === 'object' && current !== null && !Array.isArray(current) ? (current as Record<string, unknown>) : {}
}

export const importUsers = async ({
  legacy,
  target,
  schema = 'public',
}: {
  legacy: SQL
  target: Awaited<ReturnType<typeof openUsersDatabase>>['db']
  // Where the main database's tables are (only the tests use another).
  schema?: string
}) => {
  if (!SCHEMA.test(schema)) throw new Error('Not a schema name')
  const tables = new Set(
    (await legacy`SELECT tablename FROM pg_tables WHERE schemaname = ${schema}`).map((row: { tablename: string }) => row.tablename),
  )
  const usersTable = tables.has('legacy_users') ? 'legacy_users' : tables.has('users') ? 'users' : null
  const rolesTable = tables.has('legacy_roles') ? 'legacy_roles' : tables.has('roles') ? 'roles' : null
  if (!usersTable || !rolesTable) throw new Error('The main database has no users or roles to bring')

  const legacyRoles: LegacyRole[] = await legacy.unsafe(`SELECT * FROM ${schema}.${rolesTable}`)
  const legacyUsers: LegacyUser[] = await legacy.unsafe(`SELECT * FROM ${schema}.${usersTable} ORDER BY created_at`)

  const here = await target.select({ id: users.id }).from(users)
  const known = new Set(legacyUsers.map((user) => user.id))
  const strangers = here.filter((row) => !known.has(row.id))
  if (strangers.length)
    throw new Error(
      `The users service already has ${strangers.length} user(s) not from the main database: not mixing them (nothing was changed)`,
    )

  return target.transaction(async (tx) => {
    for (const role of legacyRoles)
      await tx
        .insert(roles)
        .values({
          id: role.id,
          name: role.name,
          description: role.description,
          permissions: role.permissions,
          builtIn: role.built_in,
          createdAt: role.created_at,
          updatedAt: role.updated_at,
        })
        .onConflictDoUpdate({
          target: roles.id,
          set: { name: role.name, description: role.description, permissions: role.permissions, updatedAt: role.updated_at },
        })
    let added = 0
    for (const user of legacyUsers) {
      const [row] = await tx
        .insert(users)
        .values({
          id: user.id,
          username: user.username,
          name: user.name,
          role: user.role,
          isDefault: user.is_default,
          disabledAt: user.disabled_at,
          settings: asObject(user.settings),
          createdAt: user.created_at,
        })
        .onConflictDoNothing({ target: users.id })
        .returning({ id: users.id })
      if (row) added++
    }
    const [{ total }] = await tx.select({ total: sql<number>`count(*)::int` }).from(users)
    return { from: usersTable, roles: legacyRoles.length, users: legacyUsers.length, added, total }
  })
}

if (import.meta.main) {
  const legacy = new SQL({
    url: process.env.LEGACY_DATABASE_URL ?? 'postgres://social_apis@db:5432/social_apis',
    password: readPassword(process.env.LEGACY_DATABASE_PASSWORD_FILE ?? '/run/secrets/main_db_password'),
    max: 1,
  })
  const target = await openUsersDatabase()
  try {
    const done = await importUsers({ legacy, target: target.db })
    console.log(`From ${done.from}: ${done.roles} roles, ${done.users} users (${done.added} new); the users service has ${done.total}`)
  } finally {
    await legacy.close()
    await target.close()
  }
}
