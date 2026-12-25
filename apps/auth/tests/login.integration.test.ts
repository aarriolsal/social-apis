// Against a real NATS server (scripts/nats-setup.ts's configuration) and the auth service's
// test database: the gateway signs someone in over the bus, the auth service asks the users
// service who they are, and nobody else may ask for a session, read the answers or speak in
// the auth service's place. Only with TEST_NATS_URL, TEST_NATS_SECRETS_DIR,
// TEST_AUTH_DATABASE_URL and TEST_AUTH_DATABASE_PASSWORD_FILE; skipped otherwise.

import { afterAll, describe, expect, test } from 'bun:test'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { connect, nkeyAuthenticator } from '@nats-io/transport-node'
import { LOGIN_VERSION, parseLoginReply, subjects, USERS_VERSION } from '@social-apis/contracts'
import { connectBus, readSeed, type Bus } from '@social-apis/service-kit'
import { sql } from 'drizzle-orm'
import { openAuthDatabase, readPassword } from '../src/db'
import { createLogin } from '../src/login'
import { serveLogin } from '../src/serveLogin'
import { usersOverBus } from '../src/users'

const url = process.env.TEST_NATS_URL
const dir = process.env.TEST_NATS_SECRETS_DIR
const databaseUrl = process.env.TEST_AUTH_DATABASE_URL
const run = url && dir && databaseUrl ? describe : describe.skip

const ANA = '00000000-0000-4000-8000-0000000000aa'
const PASSWORD = 'caballo bateria grapa correcta'

const opened: Bus[] = []
const bus = async (service: string) => {
  const one = connectBus({ service, url, seedFile: join(dir!, `${service}.nk`), retryMs: 600_000 })!
  opened.push(one)
  for (let i = 0; i < 50 && !one.connected(); i++) await Bun.sleep(50)
  expect(one.connected()).toBe(true)
  return one
}
const cleanups: (() => unknown)[] = []
afterAll(async () => {
  for (const cleanup of cleanups) await cleanup()
  for (const one of opened) await one.close().catch(() => {})
})

run('the login over the real bus', () => {
  test('the gateway signs someone in; the auth service asked the users service who they are', async () => {
    const { db, close } = await openAuthDatabase(databaseUrl, readPassword(process.env.TEST_AUTH_DATABASE_PASSWORD_FILE))
    cleanups.push(close)
    await db.execute(sql`TRUNCATE credentials, totp, recovery_codes, sessions, pending_logins, reset_tokens, login_attempts`)
    const [auth, gateway, users] = await Promise.all([bus('auth'), bus('gateway'), bus('users')])
    // The users service, answering who Ana is.
    const ana = {
      id: ANA,
      username: 'ana',
      name: 'Ana',
      role: 'user',
      is_default: false,
      disabled_at: null,
      created_at: new Date().toISOString(),
      settings: {},
    }
    const asked: string[] = []
    cleanups.push(
      users.subscribe(subjects.usersRequests, ({ subject, data, respond }) => {
        asked.push(subject)
        const request = data as { v: number; username?: string; id?: string | null }
        expect(request.v).toBe(USERS_VERSION)
        const found = request.username === 'ana' || request.id === ANA ? ana : null
        respond({ ok: true, result: found && subject.endsWith('.resolve') ? { ...found, role_name: 'User', permissions: [] } : found })
      }),
    )
    const login = createLogin({ db, users: usersOverBus(auth), totpKey: randomBytes(32) })
    cleanups.push(serveLogin(auth, login))
    await Bun.sleep(200)

    const ask = async (action: string, data: object) =>
      parseLoginReply(await gateway.request(subjects.loginRequest(action), { v: LOGIN_VERSION, ...data }, 10_000))

    const link = await login.resetCreate({ user_id: ANA, by: ANA })
    expect(await ask('reset-use', { token: link.token, password: PASSWORD })).toEqual({ ok: true, result: true })
    const signed = await ask('login', { username: 'ana', password: PASSWORD, ip: '192.0.2.1', agent: 'test' })
    expect(signed).toMatchObject({ ok: true, result: { kind: 'session' } })
    const token = (signed as { result: { session: { token: string } } }).result.session.token
    expect(await ask('session', { token })).toMatchObject({ ok: true, result: { user_id: ANA } })
    expect(await ask('login', { username: 'ana', password: 'no es esta', ip: '192.0.2.1', agent: 'test' })).toEqual({
      ok: false,
      error: 'invalid_credentials',
    })
    expect(asked).toContain('rpc.users.lookup')
    expect(asked).toContain('rpc.users.resolve')
  })

  test('a network’s service can’t ask for a session, answer for the auth service or read its answers', async () => {
    const raw = async (service: string) => {
      const connection = await connect({
        servers: url,
        authenticator: nkeyAuthenticator(readSeed(join(dir!, `${service}.nk`))),
        inboxPrefix: subjects.inbox(service),
      })
      cleanups.push(() => connection.close())
      return connection
    }
    const x = await raw('x')
    await expect(
      x.request(subjects.loginRequest('login'), JSON.stringify({ v: 1, username: 'ana', password: 'x', ip: '', agent: '' }), {
        timeout: 1500,
      }),
    ).rejects.toThrow()

    // Neither listen to the requests (where the passwords go) nor to the gateway's inbox.
    const errors: string[] = []
    void (async () => {
      for await (const status of x.status()) if (status.type === 'error') errors.push(String(status.error))
    })()
    x.subscribe(subjects.loginRequests)
    x.subscribe('_INBOX.gateway.>')
    await x.flush()
    await Bun.sleep(300)
    expect(errors.join(' ')).toMatch(/Permissions Violation/i)

    // The users service may not ask the auth service either.
    const users = await raw('users')
    await expect(
      users.request(subjects.loginRequest('session'), JSON.stringify({ v: 1, token: 'a'.repeat(43) }), { timeout: 1500 }),
    ).rejects.toThrow()
  })
})
