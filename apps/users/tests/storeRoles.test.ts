// Against a real PostgreSQL (the service's own test database, emptied): only with
// TEST_USERS_DATABASE_URL and TEST_USERS_DATABASE_PASSWORD_FILE; skipped otherwise.

import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { allPermissions, DEFAULT_USER_PERMISSIONS } from '@social-apis/core'
import type { RoleInfo, User } from '@social-apis/contracts'
import { sql } from 'drizzle-orm'
import { openUsersDatabase, readPassword, type UsersDatabase } from '../src/db'
import { createStore, type Store } from '../src/store'

const url = process.env.TEST_USERS_DATABASE_URL
const run = url ? describe : describe.skip

run('the roles', () => {
  let db: UsersDatabase
  let close: () => Promise<void>
  let store: Store

  beforeAll(async () => {
    ;({ db, close } = await openUsersDatabase(url, readPassword(process.env.TEST_USERS_DATABASE_PASSWORD_FILE)))
    store = createStore(db)
  })
  beforeEach(async () => {
    await db.execute(sql`TRUNCATE users, outbox RESTART IDENTITY`)
    await db.execute(sql`DELETE FROM roles WHERE NOT built_in`)
    await db.execute(sql`UPDATE roles SET permissions = ${`{${DEFAULT_USER_PERMISSIONS.join(',')}}`}::text[] WHERE id = 'user'`)
  })
  afterAll(() => close())

  test('roles: built in, the administrator’s with everything and unchangeable', async () => {
    const [admin, user] = await store.listRoles()
    expect([admin.id, user.id]).toEqual(['admin', 'user'])
    expect(admin.locked && admin.built_in).toBe(true)
    expect(admin.permissions).toEqual(allPermissions())
    expect(user.permissions).toEqual(DEFAULT_USER_PERMISSIONS)
    expect(await store.updateRole('admin', { permissions: [] })).toBe('locked_role')
    expect(await store.deleteRole('user')).toBe('built_in_role')
    expect(await store.updateRole('nope', { name: 'x' })).toBe('not_found')
  })

  test('roles: created with what they imply, changed, given to users, removed when unused', async () => {
    const created = (await store.createRole({
      id: 'auditor',
      name: 'Auditor',
      permissions: ['admin.database.destructive', 'network.x'],
    })) as RoleInfo
    expect(created.permissions).toEqual(['network.x', 'admin.database', 'admin.database.destructive'])
    expect(await store.createRole({ id: 'auditor', name: 'Otro', permissions: [] })).toBe('role_taken')
    const changed = (await store.updateRole('auditor', { name: 'Auditoría', permissions: ['admin.audit'] })) as RoleInfo
    expect([changed.name, changed.permissions]).toEqual(['Auditoría', ['admin.audit']])
    expect(await store.createUser({ username: 'luis', name: 'Luis', role: 'nope' })).toBe('role_not_found')
    const luis = (await store.createUser({ username: 'luis', name: 'Luis', role: 'auditor' })) as User
    expect(await store.updateUser(luis.id, { role: 'nope' })).toBe('role_not_found')
    expect((await store.listRoles()).find((role) => role.id === 'auditor')?.users).toBe(1)
    expect(await store.deleteRole('auditor')).toBe('role_in_use')
    await store.updateUser(luis.id, { role: 'user' })
    expect(await store.deleteRole('auditor')).toBe(true)
    expect(await store.findRole('auditor')).toBeNull()
  })
})
