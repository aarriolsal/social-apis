import { describe, expect, test } from 'bun:test'
import { createServiceKey, natsConfig, publicKeyOf } from '../src/nats-config'

describe('NATS configuration', () => {
  test('a new credential: a user seed and its public key', () => {
    const key = createServiceKey()
    expect(key.seed).toMatch(/^SU[A-Z2-7]{56}$/)
    expect(key.publicKey).toMatch(/^U[A-Z2-7]{55}$/)
    expect(publicKeyOf(key.seed)).toBe(key.publicKey)
    expect(createServiceKey().seed).not.toBe(key.seed)
  })

  test('one user per service with its permissions, and never a seed', () => {
    const keys = ['gateway', 'watchdog', 'x'].map((service) => ({ service, ...createServiceKey() }))
    const config = natsConfig(keys)
    for (const key of keys) {
      expect(config).toContain(`nkey: ${key.publicKey}`)
      expect(config).not.toContain(key.seed)
    }
    expect(config).toContain('publish: { allow: ["svc.x.>", "rpc.auth.keys"] }')
    expect(config).toContain('subscribe: { allow: ["_INBOX.x.>", "svc.watchdog.started", "svc.auth.keys"] }')
    // Only the watchdog answers requests.
    expect(config.match(/allow_responses: true/g)).toHaveLength(1)
    expect(config).not.toMatch(/allow: \[[^\]]*"(>|_INBOX\.>)"/)
  })

  test('a wrong name or key is refused, not written', () => {
    expect(() => natsConfig([{ service: 'a.b', publicKey: createServiceKey().publicKey }])).toThrow()
    expect(() => natsConfig([{ service: 'x', publicKey: 'nope' }])).toThrow()
  })
})
