import { describe, expect, test } from 'bun:test'
import { heartbeatService, subjects } from '../src'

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
