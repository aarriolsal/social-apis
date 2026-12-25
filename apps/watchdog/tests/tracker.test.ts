import { describe, expect, test } from 'bun:test'
import { parseWatchdogStatus, type Heartbeat } from '@social-apis/contracts'
import { createTracker, serviceState } from '../src/tracker'

const T0 = Date.parse('2026-12-25T10:00:00Z')

const clock = () => {
  let time = T0
  return { now: () => time, advance: (ms: number) => (time += ms) }
}

const beat = (patch: Partial<Heartbeat> = {}): Heartbeat => ({
  v: 1,
  service: 'x',
  instance: 'c1',
  state: 'running',
  version: 'dev',
  started_at: '2026-12-25T09:00:00.000Z',
  at: '2026-12-25T10:00:00.000Z',
  interval_ms: 10_000,
  memory: { rss: 100, heap: 50 },
  checks: { database: true },
  ...patch,
})

const kinds = (tracker: ReturnType<typeof createTracker>) =>
  tracker
    .status()
    .events.map((event) => event.kind)
    .reverse()

describe('one service, one copy', () => {
  test('first beat: up and ok', () => {
    const time = clock()
    const tracker = createTracker({ now: time.now })
    tracker.beat(beat())
    const status = tracker.status()
    expect(status.services).toHaveLength(1)
    expect(status.services[0]).toMatchObject({ service: 'x', state: 'ok' })
    expect(kinds(tracker)).toEqual(['up'])
  })

  test('without beats: late after 20 s, down after 30 s, and back when it beats again', () => {
    const time = clock()
    const tracker = createTracker({ now: time.now })
    tracker.beat(beat())
    time.advance(20_000)
    expect(tracker.status().services[0].state).toBe('ok')
    time.advance(1)
    expect(tracker.status().services[0].state).toBe('late')
    time.advance(10_000)
    expect(tracker.status().services[0].state).toBe('down')
    tracker.beat(beat())
    expect(tracker.status().services[0].state).toBe('ok')
    expect(kinds(tracker)).toEqual(['up', 'late', 'down', 'recovered'])
  })

  test('the time is the watchdog’s, not the one the beat says (a clock that is off)', () => {
    const time = clock()
    const tracker = createTracker({ now: time.now })
    tracker.beat(beat({ at: '2020-01-01T00:00:00.000Z' }))
    expect(tracker.status().services[0].state).toBe('ok')
  })

  test('a check failing: degraded, saying which; fixed: recovered', () => {
    const time = clock()
    const tracker = createTracker({ now: time.now })
    tracker.beat(beat())
    tracker.beat(beat({ checks: { database: false } }))
    const status = tracker.status()
    expect(status.services[0].state).toBe('degraded')
    expect(status.events[0]).toMatchObject({ kind: 'degraded', failing: ['database'] })
    tracker.beat(beat())
    expect(kinds(tracker)).toEqual(['up', 'degraded', 'recovered'])
  })

  test('another check failing while degraded is told too; the same one again is not', () => {
    const time = clock()
    const tracker = createTracker({ now: time.now })
    tracker.beat(beat({ checks: { database: false, cache: true } }))
    tracker.beat(beat({ checks: { database: false, cache: true } }))
    tracker.beat(beat({ checks: { database: false, cache: false } }))
    expect(kinds(tracker)).toEqual(['up', 'degraded', 'degraded'])
    expect(tracker.status().events[0].failing).toEqual(['database', 'cache'])
  })

  test('a stop on purpose is «stopped», not «down», and is forgotten after a while', () => {
    const time = clock()
    const tracker = createTracker({ now: time.now, forgetAfterMs: 60_000 })
    tracker.beat(beat())
    tracker.beat(beat({ state: 'stopping' }))
    time.advance(45_000)
    expect(tracker.status().services[0].state).toBe('stopped')
    time.advance(60_001)
    expect(tracker.status().services).toHaveLength(0)
    expect(kinds(tracker)).toEqual(['up', 'stopped'])
  })

  test('the same copy started again: restarted', () => {
    const time = clock()
    const tracker = createTracker({ now: time.now })
    tracker.beat(beat())
    tracker.beat(beat({ state: 'stopping' }))
    time.advance(5000)
    tracker.beat(beat({ started_at: '2026-12-25T10:00:05.000Z' }))
    expect(tracker.status().services[0].state).toBe('ok')
    expect(kinds(tracker)).toEqual(['up', 'stopped', 'restarted'])
  })

  test('a crash and a restart before it is noticed: restarted all the same', () => {
    const time = clock()
    const tracker = createTracker({ now: time.now })
    tracker.beat(beat())
    time.advance(8000)
    tracker.beat(beat({ started_at: '2026-12-25T10:00:07.000Z' }))
    expect(kinds(tracker)).toEqual(['up', 'restarted'])
  })

  test('a down copy is forgotten after a while', () => {
    const time = clock()
    const tracker = createTracker({ now: time.now, forgetAfterMs: 60_000 })
    tracker.beat(beat())
    time.advance(31_000)
    expect(tracker.status().services[0].state).toBe('down')
    time.advance(60_001)
    expect(tracker.status().services).toHaveLength(0)
  })

  test('a service beating more slowly is judged by its own interval', () => {
    const time = clock()
    const tracker = createTracker({ now: time.now })
    tracker.beat(beat({ interval_ms: 60_000 }))
    time.advance(100_000)
    expect(tracker.status().services[0].state).toBe('ok')
  })
})

describe('several copies', () => {
  test('a redeploy (a new container replaces the old one) is not a failure', () => {
    const time = clock()
    const tracker = createTracker({ now: time.now })
    tracker.beat(beat({ instance: 'old' }))
    tracker.beat(beat({ instance: 'old', state: 'stopping' }))
    time.advance(3000)
    tracker.beat(beat({ instance: 'new', started_at: '2026-12-25T10:00:03.000Z' }))
    expect(tracker.status().services[0].state).toBe('ok')
  })

  test('one down and one ok: degraded; both down: down', () => {
    const time = clock()
    const tracker = createTracker({ now: time.now })
    tracker.beat(beat({ instance: 'a' }))
    tracker.beat(beat({ instance: 'b' }))
    time.advance(25_000)
    tracker.beat(beat({ instance: 'b' }))
    time.advance(6000)
    const service = tracker.status().services[0]
    expect(service.state).toBe('degraded')
    expect(service.instances.map((instance) => `${instance.instance}:${instance.state}`).sort()).toEqual(['a:down', 'b:ok'])
    time.advance(31_000)
    expect(tracker.status().services[0].state).toBe('down')
  })

  test('the service state', () => {
    expect(serviceState(['ok', 'ok'])).toBe('ok')
    expect(serviceState(['ok', 'down'])).toBe('degraded')
    expect(serviceState(['degraded'])).toBe('degraded')
    expect(serviceState(['stopped', 'stopped'])).toBe('stopped')
    expect(serviceState(['late', 'down'])).toBe('late')
    expect(serviceState(['down', 'stopped'])).toBe('down')
    // Replaced on a redeploy: the old copy stopped, the new one runs.
    expect(serviceState(['stopped', 'ok'])).toBe('ok')
    expect(serviceState(['stopped', 'degraded'])).toBe('degraded')
  })
})

describe('status', () => {
  test('is a valid answer (the gateway would read it), services in order', () => {
    const time = clock()
    const tracker = createTracker({ now: time.now })
    tracker.beat(beat({ service: 'tiktok' }))
    tracker.beat(beat({ service: 'gateway', checks: { database: false } }))
    const status = tracker.status()
    expect(parseWatchdogStatus(JSON.parse(JSON.stringify(status)))).toEqual(status)
    expect(status.services.map((service) => service.service)).toEqual(['gateway', 'tiktok'])
  })

  test('since: when the service’s state last changed', () => {
    const time = clock()
    const tracker = createTracker({ now: time.now })
    tracker.beat(beat())
    time.advance(5000)
    tracker.beat(beat())
    expect(tracker.status().services[0].since).toBe(new Date(T0).toISOString())
    time.advance(26_000)
    expect(tracker.status().services[0].since).toBe(new Date(T0 + 31_000).toISOString())
  })

  test('keeps only the latest events, newest first', () => {
    const time = clock()
    const tracker = createTracker({ now: time.now, maxEvents: 3 })
    for (const instance of ['a', 'b', 'c', 'd']) tracker.beat(beat({ instance }))
    expect(tracker.status().events.map((event) => event.instance)).toEqual(['d', 'c', 'b'])
  })
})
