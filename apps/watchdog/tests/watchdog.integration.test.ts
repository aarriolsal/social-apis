// From one end to the other on a real NATS server (TEST_NATS_URL, TEST_NATS_SECRETS_DIR; see
// the README, «Bus»): a service beats, the watchdog tracks it, the gateway asks.

import { afterAll, expect, test } from 'bun:test'
import { join } from 'node:path'
import { parseWatchdogStatus, subjects } from '@social-apis/contracts'
import { connectBus, startHeartbeat, type Bus } from '@social-apis/service-kit'
import { createTracker } from '../src/tracker'
import { watch } from '../src/watchdog'

const url = process.env.TEST_NATS_URL
const dir = process.env.TEST_NATS_SECRETS_DIR
const opened: Bus[] = []

const bus = async (service: string) => {
  const one = connectBus({ service, url, seedFile: join(dir!, `${service}.nk`) })!
  opened.push(one)
  for (let i = 0; i < 50 && !one.connected(); i++) await Bun.sleep(50)
  return one
}

afterAll(async () => {
  for (const one of opened) await one.close()
})

test.skipIf(!url || !dir)('a beat reaches the watchdog and the gateway sees it, then its stop', async () => {
  const [watchdogBus, x, gateway] = await Promise.all([bus('watchdog'), bus('x'), bus('gateway')])
  const unwatch = watch(watchdogBus, createTracker())
  await Bun.sleep(200)

  const heartbeat = startHeartbeat({
    service: 'x',
    instance: 'it-1',
    version: 'test',
    startedAt: new Date(),
    intervalMs: 1000,
    publish: x.publish,
    checks: { database: () => true },
  })
  await Bun.sleep(300)
  const ask = async () => parseWatchdogStatus(await gateway.request(subjects.watchdogStatus, null, 2000))
  const running = await ask()
  expect(running?.services.find((service) => service.service === 'x')).toMatchObject({ state: 'ok' })

  await heartbeat.stop()
  await Bun.sleep(300)
  const stopped = await ask()
  expect(stopped?.services.find((service) => service.service === 'x')?.state).toBe('stopped')
  expect(stopped?.events.map((event) => event.kind)).toEqual(['stopped', 'up'])
  unwatch()
})
