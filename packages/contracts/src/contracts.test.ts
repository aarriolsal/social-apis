import { describe, expect, test } from 'bun:test'
import {
  busAccess,
  mayHaveToken,
  heartbeatService,
  parseHeartbeat,
  parseJson,
  parseWatchdogStatus,
  subjects,
  type Heartbeat,
  type WatchdogStatus,
} from '.'

const beat: Heartbeat = {
  v: 1,
  service: 'x',
  instance: 'a1b2c3',
  state: 'running',
  version: 'dev',
  started_at: '2026-12-25T10:00:00.000Z',
  at: '2026-12-25T10:05:00.000Z',
  interval_ms: 10_000,
  memory: { rss: 120_000_000, heap: 40_000_000 },
  checks: { database: true },
}

describe('subjects', () => {
  test('are built from valid service names only', () => {
    expect(subjects.heartbeat('x')).toBe('svc.x.heartbeat')
    expect(subjects.inbox('gateway')).toBe('_INBOX.gateway')
    // A dot or a wildcard would reach other services' subjects.
    for (const name of ['x.y', '*', '>', 'X', '', '-x', '1x', 'gate way']) expect(() => subjects.heartbeat(name)).toThrow()
  })

  test('a heartbeat subject says whose it is', () => {
    expect(heartbeatService('svc.tiktok.heartbeat')).toBe('tiktok')
    expect(heartbeatService('svc.tiktok.other')).toBeNull()
    expect(heartbeatService('svc.A.heartbeat')).toBeNull()
  })
})

describe('heartbeat', () => {
  test('a valid one is read as it is', () => {
    expect(parseHeartbeat(parseJson(JSON.stringify(beat)))).toEqual(beat)
  })

  test('a service with routes says its port and the permission they need', () => {
    const withRoutes = { ...beat, service: 'notas', http: { port: 3201, permission: 'archive.view' } }
    expect(parseHeartbeat(withRoutes)).toEqual(withRoutes)
    expect(parseHeartbeat({ ...withRoutes, http: { port: 3201, permission: null, url: 'http://evil' } })?.http).toEqual({
      port: 3201,
      permission: null,
    })
  })

  test('extra fields are dropped', () => {
    expect(parseHeartbeat({ ...beat, secret: 'x' })).toEqual(beat)
  })

  test('anything off is refused', () => {
    const broken: unknown[] = [
      null,
      'text',
      [],
      { ...beat, v: 2 },
      { ...beat, service: 'x.y' },
      { ...beat, instance: '' },
      { ...beat, state: 'dancing' },
      { ...beat, at: 'yesterday' },
      { ...beat, interval_ms: 5 },
      { ...beat, memory: { rss: -1, heap: 0 } },
      { ...beat, checks: { database: 'yes' } },
      { ...beat, checks: { 'Bad Name': true } },
      { ...beat, checks: Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`c${i}`, true])) },
      { ...beat, http: { port: 0, permission: null } },
      { ...beat, http: { port: 70_000, permission: null } },
      { ...beat, http: { port: '3201', permission: null } },
      { ...beat, http: { port: 3201 } },
      { ...beat, http: { port: 3201, permission: 'Not One' } },
    ]
    for (const value of broken) expect(parseHeartbeat(value)).toBeNull()
  })

  test('a body that is not JSON is null', () => {
    expect(parseJson('{oops')).toBeNull()
    expect(parseJson(new TextEncoder().encode('{"a":1}'))).toEqual({ a: 1 })
  })
})

describe('watchdog status', () => {
  const status: WatchdogStatus = {
    v: 1,
    at: beat.at,
    started_at: beat.started_at,
    services: [
      {
        service: 'x',
        state: 'ok',
        since: beat.started_at,
        instances: [
          { instance: 'a1', state: 'ok', version: 'dev', started_at: beat.started_at, last_seen: beat.at, memory: beat.memory, checks: {} },
        ],
      },
    ],
    events: [{ at: beat.at, service: 'x', instance: 'a1', kind: 'degraded', failing: ['database'] }],
  }

  test('a valid one is read', () => {
    expect(parseWatchdogStatus(JSON.parse(JSON.stringify(status)))).toEqual(status)
  })

  test('anything off is refused', () => {
    expect(parseWatchdogStatus({ ...status, v: 9 })).toBeNull()
    expect(parseWatchdogStatus({ ...status, services: [{ ...status.services[0], state: 'fine' }] })).toBeNull()
    expect(parseWatchdogStatus({ ...status, events: [{ ...status.events[0], kind: 'exploded' }] })).toBeNull()
  })
})

describe('who may do what on the bus', () => {
  test('a network: only its own subjects and its own inbox', () => {
    expect(busAccess('x')).toEqual({
      publish: ['svc.x.>', 'rpc.auth.keys'],
      subscribe: ['_INBOX.x.>', 'svc.watchdog.started', 'svc.auth.keys'],
      respond: false,
    })
  })

  test('the gateway may also ask the watchdog', () => {
    const access = busAccess('gateway')
    expect(access.publish.slice(0, 6)).toEqual([
      'svc.gateway.>',
      'rpc.auth.keys',
      'rpc.watchdog.>',
      'rpc.backup.>',
      'rpc.auth.token.gateway',
      'rpc.users.*',
    ])
    // JetStream: only its own consumer.
    for (const subject of access.publish.filter((each) => each.startsWith('$JS.API.CONSUMER') || each.startsWith('$JS.ACK')))
      expect(subject).toMatch(/\.EVENTS\.gateway(\.>)?$/)
    expect(access.publish.some((subject) => /STREAM\.(DELETE|PURGE|UPDATE)/.test(subject))).toBe(false)
    expect(access.respond).toBe(false)
  })

  test('the watchdog listens to every heartbeat and answers', () => {
    const access = busAccess('watchdog')
    expect(access.subscribe).toContain('svc.*.heartbeat')
    expect(access.subscribe).toContain('rpc.watchdog.>')
    expect(access.publish).toEqual(['svc.watchdog.>', 'rpc.auth.keys'])
    expect(access.respond).toBe(true)
  })

  test('only the gateway asks for tokens, only on its own subject, never for itself or the auth service', () => {
    for (const service of ['x', 'watchdog', 'backup', 'auth']) {
      expect(busAccess(service).publish.some((subject) => subject.startsWith('rpc.auth.token'))).toBe(false)
    }
    expect(busAccess('gateway').publish.filter((subject) => subject.startsWith('rpc.auth.token'))).toEqual(['rpc.auth.token.gateway'])
    expect(mayHaveToken('gateway', 'x')).toBe(true)
    for (const audience of ['gateway', 'auth']) expect(mayHaveToken('gateway', audience)).toBe(false)
    expect(mayHaveToken('x', 'tiktok')).toBe(false)
  })

  test('the auth service answers token and key requests, and publishes its keys', () => {
    const access = busAccess('auth')
    expect(access.subscribe).toEqual(expect.arrayContaining(['rpc.auth.token.*', 'rpc.auth.keys']))
    expect(access.publish[0]).toBe('svc.auth.>')
    expect(access.respond).toBe(true)
  })

  test('only the users service publishes user events and answers its requests', () => {
    const users = busAccess('users')
    expect(users.publish).toContain('evt.users.>')
    expect(users.subscribe).toContain('rpc.users.*')
    expect(users.respond).toBe(true)
    for (const service of ['x', 'gateway', 'watchdog', 'backup', 'auth'])
      expect(busAccess(service).publish.some((subject) => subject.startsWith('evt.'))).toBe(false)
  })

  test('nobody may publish everywhere or read every inbox', () => {
    for (const service of ['x', 'gateway', 'watchdog', 'telegram', 'auth', 'backup', 'users']) {
      const { publish, subscribe } = busAccess(service)
      for (const subject of [...publish, ...subscribe]) {
        expect(subject).not.toBe('>')
        expect(subject).not.toBe('_INBOX.>')
        expect(subject.startsWith('svc.*') && publish.includes(subject)).toBe(false)
      }
    }
  })
})
