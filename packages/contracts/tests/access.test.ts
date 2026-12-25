import { describe, expect, test } from 'bun:test'
import { busAccess, mayHaveToken } from '../src'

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
