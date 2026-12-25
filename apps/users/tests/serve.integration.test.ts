// The whole way with a real NATS (JetStream) and the service's real test database: the
// gateway asks and gets answers, a deleted user reaches the gateway as an event (through the
// outbox), and nobody but the gateway can ask. Only with TEST_NATS_URL, TEST_NATS_SECRETS_DIR,
// TEST_USERS_DATABASE_URL and TEST_USERS_DATABASE_PASSWORD_FILE; skipped otherwise.

import { afterAll, describe, expect, test } from 'bun:test'
import { join } from 'node:path'
import { connect, nkeyAuthenticator } from '@nats-io/transport-node'
import { parseUserEvent, subjects, type User } from '@social-apis/contracts'
import { connectBus, consumeEvents, publishEvent, readSeed, type Bus } from '@social-apis/service-kit'
import { sql } from 'drizzle-orm'
import { openUsersDatabase, readPassword } from '../src/db'
import { createOutbox } from '../src/outbox'
import { serveUsers } from '../src/serve'
import { createStore } from '../src/store'

const natsUrl = process.env.TEST_NATS_URL
const dir = process.env.TEST_NATS_SECRETS_DIR
const dbUrl = process.env.TEST_USERS_DATABASE_URL
const run = natsUrl && dir && dbUrl ? describe : describe.skip

const opened: Bus[] = []
const bus = async (service: string) => {
  const one = connectBus({ service, url: natsUrl, seedFile: join(dir!, `${service}.nk`), retryMs: 600_000 })!
  opened.push(one)
  await one.connection()
  return one
}
const cleanups: (() => unknown)[] = []
afterAll(async () => {
  for (const cleanup of cleanups) await cleanup()
  for (const one of opened) await one.close().catch(() => {})
})

run('the users service over the real bus', () => {
  test('asked by the gateway; a deletion reaches it as an event; nobody else may ask', async () => {
    const database = await openUsersDatabase(dbUrl, readPassword(process.env.TEST_USERS_DATABASE_PASSWORD_FILE))
    cleanups.push(() => database.close())
    await database.db.execute(sql`TRUNCATE users, outbox RESTART IDENTITY`)
    const usersBus = await bus('users')
    const store = createStore(database.db)
    const outbox = createOutbox({
      db: database.db,
      everyMs: 60_000,
      publish: (subject, payload, id) => publishEvent(usersBus, subject, payload, `${id}-${Date.now()}`),
    })
    cleanups.push(() => outbox.stop())
    cleanups.push(serveUsers(usersBus, store, outbox.wake))
    await store.defaultUser()

    const gateway = await bus('gateway')
    const seen: unknown[] = []
    cleanups.push(consumeEvents(gateway, subjects.userEvents, async (_subject, data) => void seen.push(parseUserEvent(data)), 500))
    await Bun.sleep(300)

    const ask = (action: string, data: object) =>
      gateway.request(subjects.usersRequest(action), { v: 1, ...data }, 5000) as Promise<{ ok: boolean; result?: unknown; error?: string }>
    const created = await ask('create', { username: 'zoe', name: 'Zoe' })
    expect(created.ok).toBe(true)
    const zoe = created.result as User
    expect((await ask('resolve', { id: null })).result).toMatchObject({ username: 'admin', role_name: 'Administrador' })
    expect(await ask('update', { id: (await store.defaultUser()).id, change: { role: 'user' } })).toEqual({
      ok: false,
      error: 'default_user',
    })
    expect(await ask('delete', { id: zoe.id })).toEqual({ ok: true, result: true })

    for (let i = 0; i < 50 && !seen.some((event) => (event as { kind: string; id: string })?.kind === 'user-deleted'); i++)
      await Bun.sleep(100)
    expect(seen).toContainEqual(expect.objectContaining({ kind: 'user-deleted', id: zoe.id }))

    // A network's service can't ask (the server refuses it: no answer).
    const x = await connect({
      servers: natsUrl,
      authenticator: nkeyAuthenticator(readSeed(join(dir!, 'x.nk'))),
      inboxPrefix: subjects.inbox('x'),
    })
    await expect(x.request(subjects.usersRequest('list'), JSON.stringify({ v: 1 }), { timeout: 1500 })).rejects.toThrow()
    await x.close()
  })
})
