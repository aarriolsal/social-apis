import { describe, expect, test } from 'bun:test'
import type { BusMessage } from '@social-apis/service-kit'
import { createTracker } from '../src/tracker'
import { watch } from '../src/watchdog'

// A bus in memory: what's published goes to who listens to a matching subject.
const memoryBus = () => {
  const handlers: [RegExp, (message: BusMessage) => void][] = []
  const published: string[] = []
  const connectHandlers: (() => void)[] = []
  const pattern = (subject: string) => new RegExp(`^${subject.replaceAll('.', '\\.').replaceAll('*', '[^.]+').replace('>', '.+')}$`)
  return {
    subscribe: (subject: string, handler: (message: BusMessage) => void) => {
      const entry: [RegExp, (message: BusMessage) => void] = [pattern(subject), handler]
      handlers.push(entry)
      return () => void handlers.splice(handlers.indexOf(entry), 1)
    },
    publish: (subject: string) => void published.push(subject),
    onConnect: (handler: () => void) => void connectHandlers.push(handler),
    connect: () => connectHandlers.forEach((handler) => handler()),
    published,
    send: (subject: string, data: unknown) => {
      let answer: unknown
      for (const [match, handler] of handlers) if (match.test(subject)) handler({ subject, data, respond: (value) => (answer = value) })
      return answer
    },
  }
}

const beat = (service: string) => ({
  v: 1,
  service,
  instance: 'c1',
  state: 'running',
  version: 'dev',
  started_at: '2026-12-25T09:00:00.000Z',
  at: '2026-12-25T10:00:00.000Z',
  interval_ms: 10_000,
  memory: { rss: 1, heap: 1 },
  checks: {},
})

describe('watchdog on the bus', () => {
  test('heartbeats are tracked and «status» is answered', () => {
    const bus = memoryBus()
    const stop = watch(bus, createTracker())
    bus.send('svc.x.heartbeat', beat('x'))
    const status = bus.send('rpc.watchdog.status', null) as { services: { service: string }[] }
    expect(status.services.map((service) => service.service)).toEqual(['x'])
    stop()
  })

  test('a beat naming another service than its subject is ignored (speaking for another)', () => {
    const bus = memoryBus()
    const stop = watch(bus, createTracker())
    bus.send('svc.x.heartbeat', beat('gateway'))
    bus.send('svc.x.heartbeat', { nonsense: true })
    const status = bus.send('rpc.watchdog.status', null) as { services: unknown[] }
    expect(status.services).toHaveLength(0)
    stop()
  })

  test('on connecting it tells every service to beat at once', () => {
    const bus = memoryBus()
    const stop = watch(bus, createTracker())
    bus.connect()
    expect(bus.published).toEqual(['svc.watchdog.started'])
    stop()
  })

  test('once stopped it listens no more', () => {
    const bus = memoryBus()
    const stop = watch(bus, createTracker())
    stop()
    expect(bus.send('rpc.watchdog.status', null)).toBeUndefined()
  })
})
