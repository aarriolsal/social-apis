// Against a real NATS server with the configuration of scripts/nats-setup.ts: that each
// service can do what it must and nothing else. Only with TEST_NATS_URL and
// TEST_NATS_SECRETS_DIR (see the README, «Bus»); skipped otherwise.

import { afterAll, describe, expect, test } from 'bun:test'
import { join } from 'node:path'
import { connect, nkeyAuthenticator, type NatsConnection } from '@nats-io/transport-node'
import { subjects } from '@social-apis/contracts'
import { connectBus, readSeed, type Bus } from '../src/bus'
import { createServiceKey } from '../src/nats-config'

const url = process.env.TEST_NATS_URL
const dir = process.env.TEST_NATS_SECRETS_DIR
const run = url && dir ? describe : describe.skip

// A raw connection as a service (to see the server's refusals, which the Bus only logs).
const raw = (service: string, seed = readSeed(join(dir!, `${service}.nk`))) =>
  connect({ servers: url, authenticator: nkeyAuthenticator(seed), inboxPrefix: subjects.inbox(service), timeout: 3000 })

const opened: (NatsConnection | Bus)[] = []
const bus = async (service: string) => {
  const one = connectBus({ service, url, seedFile: join(dir!, `${service}.nk`) })!
  opened.push(one)
  for (let i = 0; i < 50 && !one.connected(); i++) await Bun.sleep(50)
  expect(one.connected()).toBe(true)
  return one
}

// What arrives on `subject` while `act` runs (and a moment after).
const received = async (listener: Bus, subject: string, act: () => unknown) => {
  const got: unknown[] = []
  const stop = listener.subscribe(subject, ({ data }) => got.push(data))
  await Bun.sleep(200)
  await act()
  await Bun.sleep(400)
  stop()
  return got
}

afterAll(async () => {
  for (const one of opened) await ('drain' in one ? one.close() : one.close()).catch(() => {})
})

run('the bus with each service’s credential', () => {
  test('a service publishes its heartbeat and the watchdog gets it', async () => {
    const [watchdog, x] = await Promise.all([bus('watchdog'), bus('x')])
    const got = await received(watchdog, subjects.anyHeartbeat, () => x.publish(subjects.heartbeat('x'), { hello: 1 }))
    expect(got).toEqual([{ hello: 1 }])
  })

  test('a service cannot publish as another: the server drops it', async () => {
    const [watchdog, x] = await Promise.all([bus('watchdog'), bus('x')])
    // Only the subjects it tried (another service on the same server may be beating).
    const publish = () => {
      x.publish(subjects.heartbeat('gateway'), { fake: true })
      x.publish(subjects.heartbeat('tiktok'), { fake: true })
    }
    expect(await received(watchdog, subjects.heartbeat('gateway'), publish)).toEqual([])
    expect(await received(watchdog, subjects.heartbeat('tiktok'), publish)).toEqual([])
  })

  test('a service cannot listen to others’ heartbeats', async () => {
    const x = await raw('x')
    opened.push(x)
    const refused = await new Promise<string>((resolve) => {
      x.subscribe(subjects.anyHeartbeat, { callback: (error) => resolve(error ? error.message : 'allowed') })
      setTimeout(() => resolve('no answer'), 1500)
    })
    expect(refused).toMatch(/permission/i)
  })

  test('the gateway asks the watchdog and gets its answer', async () => {
    const [watchdog, gateway] = await Promise.all([bus('watchdog'), bus('gateway')])
    const stop = watchdog.subscribe(subjects.watchdogStatus, ({ respond }) => respond({ fine: true }))
    await Bun.sleep(200)
    expect(await gateway.request(subjects.watchdogStatus, null, 2000)).toEqual({ fine: true })
    stop()
  })

  test('a network service cannot ask the watchdog', async () => {
    const watchdog = await bus('watchdog')
    const stop = watchdog.subscribe(subjects.watchdogStatus, ({ respond }) => respond({ fine: true }))
    const x = await bus('x')
    await Bun.sleep(200)
    await expect(x.request(subjects.watchdogStatus, null, 1000)).rejects.toThrow()
    await Bun.sleep(1100)
    stop()
  })

  test('nobody reads another’s answers: the gateway’s inbox is only the gateway’s', async () => {
    const x = await raw('x')
    opened.push(x)
    const refused = await new Promise<string>((resolve) => {
      x.subscribe(`${subjects.inbox('gateway')}.>`, { callback: (error) => resolve(error ? error.message : 'allowed') })
      setTimeout(() => resolve('no answer'), 1500)
    })
    expect(refused).toMatch(/permission/i)
  })

  test('on connecting it says so at once (for the first heartbeat)', async () => {
    const one = connectBus({ service: 'x', url, seedFile: join(dir!, 'x.nk') })!
    opened.push(one)
    let calls = 0
    one.onConnect(() => calls++)
    for (let i = 0; i < 50 && !calls; i++) await Bun.sleep(50)
    expect(calls).toBe(1)
  })

  test('a credential the server does not know is refused', async () => {
    const stranger = createServiceKey()
    await expect(raw('x', new TextEncoder().encode(stranger.seed))).rejects.toThrow()
  })
})
