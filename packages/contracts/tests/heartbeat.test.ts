import { describe, expect, test } from 'bun:test'
import { parseHeartbeat, parseJson, type Heartbeat } from '../src'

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
})
