import { afterEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseHeartbeat, type Heartbeat } from '@social-apis/contracts'
import { connectBus, readSeed } from '../src/bus'
import { buildHeartbeat, runChecks, startHeartbeat } from '../src/heartbeat'

const identity = { service: 'x', instance: 'abc', version: 'dev', startedAt: new Date('2026-12-25T10:00:00Z') }

describe('checks', () => {
  test('each says whether it works; one that throws or is too slow counts as not', async () => {
    const checks = await runChecks(
      {
        database: () => true,
        cache: async () => false,
        broken: () => {
          throw new Error('no')
        },
        slow: () => new Promise<boolean>((resolve) => setTimeout(() => resolve(true), 200)),
        truthy: () => 1 as unknown as boolean,
        opening: () => undefined,
        openingLater: async () => undefined,
      },
      50,
    )
    // Not known yet: left out, not a failure.
    expect(checks).toEqual({ database: true, cache: false, broken: false, slow: false, truthy: false })
  })
})

describe('heartbeat', () => {
  test('what it sends is a valid heartbeat (the watchdog would read it)', () => {
    const beat = buildHeartbeat({ ...identity, intervalMs: 10_000 }, 'running', { database: true }, new Date('2026-12-25T10:00:10Z'))
    expect(parseHeartbeat(JSON.parse(JSON.stringify(beat)))).toEqual(beat)
    expect(beat.memory.rss).toBeGreaterThan(0)
  })

  const sent: [string, Heartbeat][] = []
  let running: ReturnType<typeof startHeartbeat> | null = null
  afterEach(async () => {
    sent.length = 0
    await running?.stop()
    running = null
  })

  test('beats at once, then every interval, on its own subject', async () => {
    running = startHeartbeat({ ...identity, intervalMs: 40, publish: (subject, beat) => sent.push([subject, beat]) })
    await Bun.sleep(130)
    expect(sent.length).toBeGreaterThanOrEqual(3)
    expect(sent.every(([subject, beat]) => subject === 'svc.x.heartbeat' && beat.state === 'running')).toBe(true)
  })

  test('its last beat says it is stopping, and then it stops', async () => {
    running = startHeartbeat({ ...identity, intervalMs: 40, publish: (subject, beat) => sent.push([subject, beat]) })
    await Bun.sleep(10)
    await running.stop()
    running = null
    const count = sent.length
    expect(sent.at(-1)![1].state).toBe('stopping')
    await Bun.sleep(100)
    expect(sent.length).toBe(count)
  })

  test('a slow check does not pile beats up', async () => {
    let calls = 0
    running = startHeartbeat({
      ...identity,
      intervalMs: 20,
      checks: { slow: () => new Promise<boolean>((resolve) => setTimeout(() => resolve(true), 1000)) },
      publish: () => {
        calls++
      },
    })
    await Bun.sleep(150)
    // Still waiting for the first one (2 s for a check to count as failed).
    expect(calls).toBe(0)
  })
})

describe('credential', () => {
  const dir = mkdtempSync(join(tmpdir(), 'service-kit-'))
  afterEach(() => rmSync(join(dir, 'seed'), { force: true }))

  test('only a user seed is accepted', () => {
    writeFileSync(join(dir, 'seed'), `SU${'A'.repeat(56)}\n`)
    expect(new TextDecoder().decode(readSeed(join(dir, 'seed')))).toBe(`SU${'A'.repeat(56)}`)
    // An account or operator seed, or anything else, is refused.
    for (const wrong of [`SA${'A'.repeat(56)}`, 'password', '']) {
      writeFileSync(join(dir, 'seed'), wrong)
      expect(() => readSeed(join(dir, 'seed'))).toThrow()
    }
  })

  test('the error never shows the file content', () => {
    writeFileSync(join(dir, 'seed'), 'my-secret-value')
    expect(() => readSeed(join(dir, 'seed'))).toThrow(/is not an NKey user seed$/)
    try {
      readSeed(join(dir, 'seed'))
    } catch (error) {
      expect(String(error)).not.toContain('my-secret-value')
    }
  })

  test('without NATS_URL there is no bus; without a credential either', () => {
    expect(connectBus({ service: 'x', url: '' })).toBeNull()
    expect(connectBus({ service: 'x', url: 'nats://127.0.0.1:1', seedFile: join(dir, 'missing') })).toBeNull()
  })
})
