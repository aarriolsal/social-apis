import { describe, expect, test } from 'bun:test'
import { HEARTBEAT_VERSION } from '@social-apis/contracts'
import { createRegistry } from '../src/registry'

const beat = (service: string, extra: Record<string, unknown> = {}) => ({
  v: HEARTBEAT_VERSION,
  service,
  instance: 'one',
  state: 'running',
  version: 'dev',
  started_at: new Date().toISOString(),
  at: new Date().toISOString(),
  interval_ms: 10_000,
  memory: { rss: 1, heap: 1 },
  checks: {},
  ...extra,
})

describe('the app services’ registry', () => {
  let clock = 0
  const fresh = () => createRegistry({ networks: ['x', 'tiktok'], now: () => clock })

  test('a service that announces routes is found at its own name and port', () => {
    const registry = fresh()
    registry.hear('svc.notas.heartbeat', beat('notas', { http: { port: 3201, permission: 'archive.view' } }))
    expect(registry.find('notas')).toEqual({ name: 'notas', url: 'http://notas:3201', permission: 'archive.view', instances: 1 })
    expect(registry.find('otro')).toBeNull()
    expect(registry.list().map((each) => each.name)).toEqual(['notas'])
  })

  test('only from its own subject, only names for a service, only known permissions', () => {
    const registry = fresh()
    // Another beating for it (the bus wouldn't let it, and here it isn't believed either).
    registry.hear('svc.malo.heartbeat', beat('notas', { http: { port: 3201, permission: null } }))
    // The gateway's own routes, a network, a core service.
    for (const name of ['admin', 'auth', 'x', 'users', 'media'])
      registry.hear(`svc.${name}.heartbeat`, beat(name, { http: { port: 3201, permission: null } }))
    registry.hear('svc.raro.heartbeat', beat('raro', { http: { port: 3201, permission: 'everything' } }))
    // Not a heartbeat at all.
    registry.hear('svc.roto.heartbeat', { service: 'roto', http: { port: 1 } })
    expect(registry.list()).toEqual([])
    // Without routes: nothing to forward.
    registry.hear('svc.solo.heartbeat', beat('solo'))
    expect(registry.find('solo')).toBeNull()
  })

  test('forgotten when it stops, or after three missed beats; back when it beats again', () => {
    const registry = fresh()
    const http = { port: 3201, permission: null }
    registry.hear('svc.notas.heartbeat', beat('notas', { http }))
    registry.hear('svc.notas.heartbeat', beat('notas', { http, instance: 'two' }))
    expect(registry.find('notas')?.instances).toBe(2)
    registry.hear('svc.notas.heartbeat', beat('notas', { http, state: 'stopping' }))
    expect(registry.find('notas')?.instances).toBe(1)
    clock += 29_999
    expect(registry.find('notas')).not.toBeNull()
    clock += 1
    expect(registry.find('notas')).toBeNull()
    registry.hear('svc.notas.heartbeat', beat('notas', { http }))
    expect(registry.find('notas')).not.toBeNull()
  })

  test('where it is can be changed for development (all on this computer)', () => {
    const registry = createRegistry({ networks: [], urlTemplate: 'http://localhost:{port}' })
    registry.hear('svc.notas.heartbeat', beat('notas', { http: { port: 3201, permission: null } }))
    expect(registry.find('notas')?.url).toBe('http://localhost:3201')
  })
})
