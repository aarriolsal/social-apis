// Against a real NATS server (with JetStream) and the configuration of scripts/nats-setup.ts:
// events published by the users service reach the gateway, even the ones sent while it was
// away, and nobody else can read them or take the gateway's consumer. Only with
// TEST_NATS_URL and TEST_NATS_SECRETS_DIR (see the README, «Bus»); skipped otherwise.

import { afterAll, describe, expect, test } from 'bun:test'
import { join } from 'node:path'
import { jetstream, jetstreamManager } from '@nats-io/jetstream'
import { connect, nkeyAuthenticator } from '@nats-io/transport-node'
import { subjects, userEvent } from '@social-apis/contracts'
import { connectBus, readSeed, type Bus } from '../src/bus'
import { consumeEvents, publishEvent } from '../src/events'

const url = process.env.TEST_NATS_URL
const dir = process.env.TEST_NATS_SECRETS_DIR
const run = url && dir ? describe : describe.skip
const USER = '0b8e3a52-3f1e-4c55-9d43-8f8d5d1b2c3a'

const opened: Bus[] = []
const bus = async (service: string) => {
  const one = connectBus({ service, url, seedFile: join(dir!, `${service}.nk`), retryMs: 600_000 })!
  opened.push(one)
  await one.connection()
  return one
}
const stops: (() => void)[] = []
afterAll(async () => {
  for (const stop of stops) stop()
  for (const one of opened) await one.close().catch(() => {})
})

const raw = (service: string) =>
  connect({ servers: url, authenticator: nkeyAuthenticator(readSeed(join(dir!, `${service}.nk`))), inboxPrefix: subjects.inbox(service) })

run('events over JetStream', () => {
  test('what the users service publishes reaches the gateway, also what was sent while it was away', async () => {
    const users = await bus('users')
    const run = Date.now().toString(36)
    await publishEvent(users, subjects.userEvent('user-deleted'), userEvent('user-deleted', USER), `before-${run}`)
    const gateway = await bus('gateway')
    const got: unknown[] = []
    const stop = consumeEvents(gateway, subjects.userEvents, async (_subject, data) => void got.push(data), 500)
    await publishEvent(users, subjects.userEvent('user-created'), userEvent('user-created', USER), `after-${run}`)
    for (let i = 0; i < 60 && got.length < 2; i++) await Bun.sleep(100)
    const kinds = got.map((event) => (event as { kind: string }).kind)
    expect(kinds).toContain('user-deleted')
    expect(kinds).toContain('user-created')
    // Only one reader of the gateway's consumer at a time in these tests.
    stop()
    await Bun.sleep(300)
  })

  test('the same event sent twice is kept once', async () => {
    const users = await bus('users')
    const connection = await users.connection()
    const id = `twice-${Date.now()}`
    const js = jetstream(connection)
    const first = await js.publish(subjects.userEvent('user-updated'), JSON.stringify(userEvent('user-updated', USER)), { msgID: id })
    const second = await js.publish(subjects.userEvent('user-updated'), JSON.stringify(userEvent('user-updated', USER)), { msgID: id })
    expect(second.duplicate).toBe(true)
    expect(second.seq).toBe(first.seq)
  })

  test('a failed event comes back until it works', async () => {
    const users = await bus('users')
    const gateway = await bus('gateway')
    let tries = 0
    const id = `retry-${Date.now()}`
    const seen = new Promise<void>((resolve) => {
      stops.push(
        consumeEvents(
          gateway,
          subjects.userEvents,
          async (_subject, data) => {
            if ((data as { at: string }).at !== id) return
            tries++
            if (tries < 3) throw new Error('not yet')
            resolve()
          },
          200,
        ),
      )
    })
    await publishEvent(users, subjects.userEvent('user-updated'), { ...userEvent('user-updated', USER), at: id }, id)
    await seen
    expect(tries).toBe(3)
  })

  test('nobody else can publish user events, read them, or use the gateway’s consumer', async () => {
    const x = await raw('x')
    await expect(jetstream(x).publish(subjects.userEvent('user-deleted'), '{}', { timeout: 1500 })).rejects.toThrow()
    const jsm = await jetstreamManager(x, { checkAPI: false })
    await expect(jsm.consumers.info('EVENTS', 'gateway')).rejects.toThrow()
    await expect(jsm.consumers.add('EVENTS', { durable_name: 'x', filter_subject: 'evt.>' })).rejects.toThrow()
    await expect(jsm.consumers.delete('EVENTS', 'gateway')).rejects.toThrow()
    await expect(jsm.streams.delete('EVENTS')).rejects.toThrow()
    const errors: string[] = []
    x.subscribe('evt.>', {
      callback: (error) => {
        if (error) errors.push(error.message)
      },
    })
    await Bun.sleep(400)
    expect(errors.length).toBe(1)
    await x.close()
    // Not even the gateway can delete the stream or another's consumer.
    const gateway = await raw('gateway')
    const gatewayJsm = await jetstreamManager(gateway, { checkAPI: false })
    await expect(gatewayJsm.streams.delete('EVENTS')).rejects.toThrow()
    await expect(gatewayJsm.streams.purge('EVENTS')).rejects.toThrow()
    await gateway.close()
  })
})
