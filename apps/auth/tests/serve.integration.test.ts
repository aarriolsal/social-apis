// Against a real NATS server with the configuration of scripts/nats-setup.ts: the gateway
// gets a token from the auth service and a network's service accepts it, and nobody else can
// get one, answer in the auth service's place or read the tokens it hands out. Only with
// TEST_NATS_URL and TEST_NATS_SECRETS_DIR (see the README, «Bus»); skipped otherwise.

import { afterAll, describe, expect, test } from 'bun:test'
import { join } from 'node:path'
import { connect, nkeyAuthenticator } from '@nats-io/transport-node'
import { subjects } from '@social-apis/contracts'
import { connectBus, createTokenSource, createTokenVerifier, readSeed, TokenError, type Bus } from '@social-apis/service-kit'
import { createIssuer } from '../src/keys'
import { serveAuth } from '../src/serve'

const USER = '0b8e3a52-3f1e-4c55-9d43-8f8d5d1b2c3a'
const url = process.env.TEST_NATS_URL
const dir = process.env.TEST_NATS_SECRETS_DIR
const run = url && dir ? describe : describe.skip

const opened: Bus[] = []
const bus = async (service: string) => {
  const one = connectBus({ service, url, seedFile: join(dir!, `${service}.nk`), retryMs: 600_000 })!
  opened.push(one)
  for (let i = 0; i < 50 && !one.connected(); i++) await Bun.sleep(50)
  expect(one.connected()).toBe(true)
  return one
}
const stops: (() => void)[] = []
afterAll(async () => {
  for (const stop of stops) stop()
  for (const one of opened) await one.close().catch(() => {})
})

run('tokens over the real bus', () => {
  test('the gateway gets one and the network’s service takes it', async () => {
    const issuer = await createIssuer()
    const [auth, gateway, x] = await Promise.all([bus('auth'), bus('gateway'), bus('x')])
    stops.push(serveAuth(auth, issuer))
    await Bun.sleep(200)
    const token = await createTokenSource({ bus: gateway }).tokenFor('x', USER)
    const checked = await createTokenVerifier({ bus: x, audience: 'x' }).check(token)
    expect(checked).toMatchObject({ ok: true, claims: { sub: USER, azp: 'gateway' } })
    // And not somewhere else.
    expect((await createTokenVerifier({ bus: x, audience: 'tiktok' }).check(token)).ok).toBe(false)
  })

  test('a network’s service cannot ask for one, not even on the gateway’s subject', async () => {
    const x = await bus('x')
    await expect(createTokenSource({ bus: x }).tokenFor('tiktok', USER)).rejects.toThrow(TokenError)
    // Raw, to see the server refuse it (the bus only fails the request).
    const raw = await connect({
      servers: url,
      authenticator: nkeyAuthenticator(readSeed(join(dir!, 'x.nk'))),
      inboxPrefix: subjects.inbox('x'),
    })
    await expect(
      raw.request(subjects.authToken('gateway'), JSON.stringify({ v: 1, aud: 'tiktok', sub: null }), { timeout: 1500 }),
    ).rejects.toThrow()
    await raw.close()
  })

  test('nobody but the auth service can listen for token requests (and answer them)', async () => {
    const errors: string[] = []
    const raw = await connect({
      servers: url,
      authenticator: nkeyAuthenticator(readSeed(join(dir!, 'x.nk'))),
      inboxPrefix: subjects.inbox('x'),
    })
    raw.subscribe(subjects.authTokenRequests, {
      callback: (error) => {
        if (error) errors.push(error.message)
      },
    })
    raw.subscribe('_INBOX.gateway.>', {
      callback: (error) => {
        if (error) errors.push(error.message)
      },
    })
    await Bun.sleep(500)
    expect(errors).toHaveLength(2)
    for (const error of errors) expect(error.toLowerCase()).toContain('permission')
    await raw.close()
  })

  test('every service can get the public keys, and they hold no private part', async () => {
    const watchdog = await bus('watchdog')
    const keys = (await watchdog.request(subjects.authKeysRequest, { v: 1 }, 3000)) as { keys: Record<string, unknown>[] }
    expect(keys.keys.length).toBeGreaterThan(0)
    for (const key of keys.keys) expect('d' in key).toBe(false)
  })
})
