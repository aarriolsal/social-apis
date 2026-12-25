import { describe, expect, test } from 'bun:test'
import type { InstanceStatus, WatchdogStatus } from '@social-apis/contracts'
import { servicesStatus } from '../src/services'

const instance = (patch: Partial<InstanceStatus> = {}): InstanceStatus => ({
  instance: 'c1',
  state: 'ok',
  version: 'v1',
  started_at: '2026-12-25T09:00:00.000Z',
  last_seen: '2026-12-25T10:00:00.000Z',
  memory: { rss: 100, heap: 10 },
  checks: { database: true },
  ...patch,
})

const status = (services: WatchdogStatus['services']): WatchdogStatus => ({
  v: 1,
  at: '2026-12-25T10:00:00.000Z',
  started_at: '2026-12-25T08:00:00.000Z',
  services,
  events: [{ at: '2026-12-25T09:00:00.000Z', service: 'x', instance: 'c1', kind: 'up' }],
})

const since = '2026-12-25T09:00:00.000Z'

describe('services status', () => {
  test('without a bus: the HTTP check, and no watchdog', () => {
    const result = servicesStatus({ remote: ['x', 'tiktok'], inProcess: ['threads'], bus: false, status: null, http: { x: 'ok' } })
    expect(result.watchdog).toBe('off')
    expect(result.services.map((row) => `${row.id}:${row.state}`)).toEqual(['gateway:ok', 'x:ok', 'tiktok:down', 'threads:in_process'])
  })

  test('with a bus but the watchdog not answering: says so, and the HTTP check', () => {
    const result = servicesStatus({ remote: ['x'], inProcess: [], bus: true, status: null, http: { x: 'ok' } })
    expect(result.watchdog).toBe('down')
    expect(result.services.map((row) => `${row.id}:${row.state}`)).toEqual(['gateway:ok', 'watchdog:down', 'x:ok'])
  })

  test('with the watchdog: its states, and «unknown» for one that never beat', () => {
    const result = servicesStatus({
      remote: ['x', 'tiktok'],
      inProcess: [],
      bus: true,
      http: {},
      status: status([
        { service: 'gateway', state: 'ok', since, instances: [instance()] },
        { service: 'watchdog', state: 'ok', since, instances: [instance({ checks: {} })] },
        { service: 'x', state: 'degraded', since, instances: [instance({ checks: { database: false } })] },
      ]),
    })
    expect(result.watchdog).toBe('ok')
    expect(result.services.map((row) => `${row.id}:${row.state}`)).toEqual([
      'gateway:ok',
      'watchdog:ok',
      'auth:unknown',
      'users:unknown',
      'backup:unknown',
      'x:degraded',
      'tiktok:unknown',
    ])
    expect(result.services.find((row) => row.id === 'x')).toMatchObject({ failing: ['database'], memory: 100, instances: 1, version: 'v1' })
    expect(result.events).toHaveLength(1)
  })

  test('several copies: memory added up, the oldest start, only live ones counted', () => {
    const result = servicesStatus({
      remote: ['x'],
      inProcess: [],
      bus: true,
      http: {},
      status: status([
        {
          service: 'x',
          state: 'degraded',
          since,
          instances: [
            instance({ instance: 'a', memory: { rss: 100, heap: 1 }, started_at: '2026-12-25T08:00:00.000Z' }),
            instance({ instance: 'b', memory: { rss: 50, heap: 1 }, last_seen: '2026-12-25T10:00:05.000Z' }),
            instance({ instance: 'c', state: 'down', memory: { rss: 999, heap: 1 } }),
          ],
        },
      ]),
    })
    const x = result.services.find((row) => row.id === 'x')!
    expect(x).toMatchObject({ memory: 150, instances: 2, started_at: '2026-12-25T08:00:00.000Z', last_seen: '2026-12-25T10:00:05.000Z' })
  })

  test('a stopped service: no memory, no live copies', () => {
    const result = servicesStatus({
      remote: ['x'],
      inProcess: [],
      bus: true,
      http: {},
      status: status([{ service: 'x', state: 'stopped', since, instances: [instance({ state: 'stopped' })] }]),
    })
    expect(result.services.find((row) => row.id === 'x')).toMatchObject({ state: 'stopped', memory: null, instances: 0 })
  })

  test('a service the gateway does not know of (added later) is still shown', () => {
    const result = servicesStatus({
      remote: [],
      inProcess: [],
      bus: true,
      http: {},
      status: status([{ service: 'mailer', state: 'ok', since, instances: [instance()] }]),
    })
    expect(result.services.map((row) => row.id)).toEqual(['gateway', 'watchdog', 'auth', 'users', 'backup', 'mailer'])
  })
})
