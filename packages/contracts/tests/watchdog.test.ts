import { describe, expect, test } from 'bun:test'
import { parseWatchdogStatus, type Heartbeat, type WatchdogStatus } from '../src'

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
