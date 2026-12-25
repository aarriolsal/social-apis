// Against a real PostgreSQL (the service's own test database, emptied): only with
// TEST_USERS_DATABASE_URL and TEST_USERS_DATABASE_PASSWORD_FILE; skipped otherwise.

import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { allPermissions, DEFAULT_USER_PERMISSIONS, ROLE_ID as CORE_ROLE_ID } from '@social-apis/core'
import { parseUserEvent, ROLE_ID, type RoleInfo, type User } from '@social-apis/contracts'
import { sql } from 'drizzle-orm'
import { openUsersDatabase, readPassword, type UsersDatabase } from '../src/db'
import { createOutbox } from '../src/outbox'
import { answer } from '../src/serve'
import { createStore, type Store } from '../src/store'

const url = process.env.TEST_USERS_DATABASE_URL
const run = url ? describe : describe.skip

test('role ids are read the same in the contracts and in core', () => {
  expect(ROLE_ID.source).toBe(CORE_ROLE_ID.source)
})

run('the users service’s data', () => {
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

  const events = async () =>
    (await db.execute<{ subject: string; payload: unknown }>(sql`SELECT subject, payload FROM outbox ORDER BY id`)).map((row) => ({
      subject: row.subject,
      event: parseUserEvent(typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload),
    }))

  test('there is one default user, an administrator, made once even if asked at the same time', async () => {
    const all = await Promise.all([store.defaultUser(), store.defaultUser(), store.defaultUser()])
    expect(new Set(all.map((user) => user.id)).size).toBe(1)
    expect([all[0].username, all[0].role, all[0].is_default]).toEqual(['admin', 'admin', true])
    expect((await events()).map((row) => row.subject)).toEqual(['evt.users.user-created.v1'])
  })

  test('the default user stays an enabled administrator', async () => {
    const admin = await store.defaultUser()
    expect(await store.updateUser(admin.id, { role: 'user' })).toBe('default_user')
    expect(await store.updateUser(admin.id, { disabled: true })).toBe('default_user')
    expect(await store.deleteUser(admin.id)).toBe('default_user')
  })

  test('usernames are unique ignoring case; admins can be added and removed', async () => {
    await store.defaultUser()
    expect(await store.createUser({ username: 'ADMIN', name: 'Otro' })).toBe('username_taken')
    const second = (await store.createUser({ username: 'ana', name: 'Ana', role: 'admin' })) as User
    expect(second.role).toBe('admin')
    expect(await store.updateUser(second.id, { username: 'Admin' })).toBe('username_taken')
    expect(((await store.updateUser(second.id, { role: 'user', name: 'Ana B' })) as User).name).toBe('Ana B')
    expect(((await store.updateUser(second.id, { disabled: true })) as User).disabled_at).not.toBeNull()
    expect(await store.deleteUser(second.id)).toBe(true)
    expect(await store.findUser(second.id)).toBeNull()
    expect(await store.deleteUser(second.id)).toBe('not_found')
  })

  test('there is always an enabled administrator, even with two changes at once', async () => {
    const admin = await store.defaultUser()
    // Not the default one, so only the «last administrator» rule protects it.
    await db.execute(sql`UPDATE users SET is_default = false WHERE id = ${admin.id}`)
    const other = (await store.createUser({ username: 'eva', name: 'Eva', role: 'admin' })) as User
    const results = await Promise.all([store.updateUser(admin.id, { role: 'user' }), store.updateUser(other.id, { role: 'user' })])
    expect(results.filter((result) => result === 'last_admin')).toHaveLength(1)
    const admins = (await store.listUsers()).filter((user) => user.role === 'admin' && !user.disabled_at)
    expect(admins).toHaveLength(1)
  })

  test('a user by username, ignoring case', async () => {
    const admin = await store.defaultUser()
    expect((await store.lookup('ADMIN'))?.id).toBe(admin.id)
    expect(await store.lookup('nadie')).toBeNull()
    expect(await store.lookup("admin' OR '1'='1")).toBeNull()
  })

  test('who a request is: with the role’s permissions, none while disabled, unknown is null', async () => {
    const admin = await store.resolve(null)
    expect(admin?.permissions).toEqual(allPermissions())
    expect(admin?.role_name).toBe('Administrador')
    const luis = (await store.createUser({ username: 'luis', name: 'Luis' })) as User
    expect((await store.resolve(luis.id))?.permissions).toEqual(DEFAULT_USER_PERMISSIONS)
    await store.updateUser(luis.id, { disabled: true })
    expect((await store.resolve(luis.id))?.permissions).toEqual([])
    expect(await store.resolve('11111111-1111-4111-8111-111111111111')).toBeNull()
  })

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

  test('preferences change one by one, null removes one, and all can be reset', async () => {
    const admin = await store.defaultUser()
    expect(await store.updateSettings(admin.id, { theme: 'dark', autoplay: false })).toEqual({ theme: 'dark', autoplay: false })
    expect(await store.updateSettings(admin.id, { theme: null, language: 'en' })).toEqual({ autoplay: false, language: 'en' })
    await store.resetSettings()
    expect((await store.findUser(admin.id))?.settings).toEqual({})
  })

  test('preferences broken by the old import are mended in order, and never break again', async () => {
    const admin = await store.defaultUser()
    // As they were found: the imported JSON text, then each change made a list.
    await db.execute(
      sql`UPDATE users SET settings = jsonb_build_array(to_jsonb('{"theme":"system","language":"en","history":true}'::text), '{"language":"es"}'::jsonb, '{"theme":"light"}'::jsonb, '{"theme":"system"}'::jsonb) WHERE id = ${admin.id}`,
    )
    const other = await store.createUser({ username: 'texto', name: 'Texto' })
    if (typeof other === 'string') throw new Error(other)
    await db.execute(sql`UPDATE users SET settings = to_jsonb('{"autoplay":false}'::text) WHERE id = ${other.id}`)
    const migration = await Bun.file(new URL('../drizzle/0001_settings_objects.sql', import.meta.url)).text()
    for (const statement of migration.split('--> statement-breakpoint')) await db.execute(sql.raw(statement))
    expect((await store.findUser(admin.id))?.settings).toEqual({ theme: 'system', language: 'es', history: true })
    expect((await store.findUser(other.id))?.settings).toEqual({ autoplay: false })
    // A change onto something that isn't an object starts from an empty one.
    await db.execute(sql`UPDATE users SET settings = '"roto"'::jsonb WHERE id = ${other.id}`)
    expect(await store.updateSettings(other.id, { theme: 'dark' })).toEqual({ theme: 'dark' })
  })

  test('every change writes its event; a refused one writes none', async () => {
    const admin = await store.defaultUser()
    const ana = (await store.createUser({ username: 'ana', name: 'Ana' })) as User
    await store.updateUser(ana.id, { name: 'Ana B' })
    expect(await store.updateUser(admin.id, { role: 'user' })).toBe('default_user')
    await store.createRole({ id: 'lectura', name: 'Lectura', permissions: [] })
    await store.deleteUser(ana.id)
    expect((await events()).map((row) => [row.event?.kind, row.event?.id])).toEqual([
      ['user-created', admin.id],
      ['user-created', ana.id],
      ['user-updated', ana.id],
      ['role-changed', 'lectura'],
      ['user-deleted', ana.id],
    ])
  })

  test('the outbox sends in order, keeps what failed for later, and sends it once it can', async () => {
    await store.defaultUser()
    await store.createUser({ username: 'ana', name: 'Ana' })
    const sent: string[] = []
    let down = true
    const outbox = createOutbox({
      db,
      everyMs: 60_000,
      publish: async (subject, _payload, id) => {
        if (down) throw new Error('bus down')
        sent.push(`${id} ${subject}`)
      },
    })
    expect(await outbox.flush()).toBe(0)
    expect(outbox.healthy()).toBe(false)
    down = false
    expect(await outbox.flush()).toBe(2)
    expect(sent).toEqual(['users-1 evt.users.user-created.v1', 'users-2 evt.users.user-created.v1'])
    expect(await outbox.flush()).toBe(0)
    expect(outbox.healthy()).toBe(true)
    outbox.stop()
  })

  test('requests from the bus: checked field by field, refusals as codes', async () => {
    const changed: string[] = []
    const note = () => void changed.push('x')
    const admin = await store.defaultUser()
    expect(await answer(store, 'resolve', { v: 1, id: null }, note)).toMatchObject({ ok: true, result: { id: admin.id } })
    expect(await answer(store, 'create', { v: 1, username: 'a b', name: 'X' }, note)).toEqual({ ok: false, error: 'invalid_request' })
    expect(await answer(store, 'create', { v: 2, username: 'ab', name: 'X' }, note)).toEqual({ ok: false, error: 'invalid_request' })
    expect(await answer(store, 'update', { v: 1, id: admin.id, change: { role: 'user' } }, note)).toEqual({
      ok: false,
      error: 'default_user',
    })
    expect(await answer(store, 'settings', { v: 1, id: admin.id, change: { nested: { a: 1 } } }, note)).toEqual({
      ok: false,
      error: 'invalid_request',
    })
    expect(await answer(store, 'create', { v: 1, username: 'bea', name: 'Bea' }, note)).toMatchObject({
      ok: true,
      result: { username: 'bea' },
    })
    expect(changed).toHaveLength(1)
  })
})

const legacyUrl = process.env.TEST_DATABASE_URL
const runImport = url && legacyUrl ? describe : describe.skip

runImport('bringing the users from the main database', () => {
  test('keeps ids, roles and preferences; again changes nothing; refuses users of another origin', async () => {
    const { SQL } = await import('bun')
    const { importUsers } = await import('../src/import')
    const legacy = new SQL({ url: legacyUrl, password: readPassword(process.env.DATABASE_PASSWORD_FILE), max: 1 })
    const target = await openUsersDatabase(url, readPassword(process.env.TEST_USERS_DATABASE_PASSWORD_FILE))
    try {
      await target.db.execute(sql`TRUNCATE users, outbox RESTART IDENTITY`)
      // A main database as it was: its own users and roles tables (in a throwaway schema).
      await legacy.unsafe(`DROP SCHEMA IF EXISTS import_test CASCADE; CREATE SCHEMA import_test;
        CREATE TABLE import_test.roles (id text PRIMARY KEY, name text, description text, permissions text[], built_in boolean, created_at timestamptz, updated_at timestamptz);
        CREATE TABLE import_test.users (id uuid PRIMARY KEY, username text, name text, role text, is_default boolean, disabled_at timestamptz, settings jsonb, created_at timestamptz);
        INSERT INTO import_test.roles VALUES ('admin','Administrador','','{}',true,now(),now()), ('user','Usuario','','{network.*}',true,now(),now()), ('lectura','Lectura','solo ver','{archive.view}',false,now(),now());
        INSERT INTO import_test.users VALUES ('0b8e3a52-3f1e-4c55-9d43-8f8d5d1b2c3a','admin','Admin','admin',true,null,'{"language":"en"}',now() - interval '1 day'),
          ('1c8e3a52-3f1e-4c55-9d43-8f8d5d1b2c3a','ana','Ana','lectura',false,now(),to_jsonb('{"theme":"dark"}'::text),now());`)
      const scopedImport = (into: typeof target.db) => importUsers({ legacy, target: into, schema: 'import_test' })
      const first = await scopedImport(target.db)
      expect([first.roles, first.users, first.added, first.total]).toEqual([3, 2, 2, 2])
      const store = createStore(target.db)
      const admin = await store.resolve(null)
      expect([admin?.id, admin?.settings]).toEqual(['0b8e3a52-3f1e-4c55-9d43-8f8d5d1b2c3a', { language: 'en' }])
      expect((await store.findRole('user'))?.permissions).toEqual(['network.*'])
      const ana = await store.findUser('1c8e3a52-3f1e-4c55-9d43-8f8d5d1b2c3a')
      expect([ana?.role, ana?.disabled_at !== null]).toEqual(['lectura', true])
      // Preferences that were JSON text come as an object.
      expect(ana?.settings).toEqual({ theme: 'dark' })
      expect((await scopedImport(target.db)).added).toBe(0)
      await store.createUser({ username: 'nueva', name: 'Nueva' })
      await expect(scopedImport(target.db)).rejects.toThrow('not mixing')
    } finally {
      await legacy.unsafe(`DROP SCHEMA IF EXISTS import_test CASCADE`)
      await legacy.close()
      await target.close()
    }
  })
})
