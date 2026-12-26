import { afterAll, describe, expect, test } from 'bun:test'
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { StoredObject } from '@social-apis/storage'
import { createBackups, type BackupStore } from '../src/backups'
import { backupName } from '../src/names'

const tmp = mkdtempSync(join(tmpdir(), 'backups-'))
afterAll(() => rmSync(tmp, { recursive: true, force: true }))

// Storage in memory, with its calls written down.
const memoryStore = (initial: string[] = []) => {
  const objects = new Map<string, number>(initial.map((key) => [key, 1]))
  const calls: string[] = []
  const store: BackupStore = {
    list: async () => [...objects].map(([key, bytes]): StoredObject => ({ key, bytes, modified: new Date().toISOString() })),
    exists: async (key) => objects.has(key),
    remove: async (key) => {
      calls.push(`remove ${key}`)
      objects.delete(key)
    },
    uploadVerified: async (key, path) => {
      calls.push(`upload ${key}`)
      const bytes = Bun.file(path).size
      objects.set(key, bytes)
      return { bytes, sha256: 'x' }
    },
  }
  return { store, objects, calls }
}

const clock = (iso: string) => {
  let time = Date.parse(iso)
  return { now: () => new Date(time), advance: (ms: number) => (time += ms) }
}

const dumpOk = async (out: string) => writeFileSync(out, 'encrypted bytes')

describe('making a copy', () => {
  test('dumped, uploaded under its name, the temporary file gone', async () => {
    const { store, objects } = memoryStore()
    const time = clock('2026-12-25T10:00:00Z')
    const backups = createBackups({ storage: store, dump: dumpOk, tmpDir: tmp, now: time.now, log: () => {} })
    const made = await backups.create('manual')
    expect(made).toEqual({
      name: 'social_apis-20261225-100000-manual.dump.age',
      bytes: 15,
      created_at: '2026-12-25T10:00:00.000Z',
      label: 'manual',
    })
    expect([...objects.keys()]).toEqual([made.name])
    expect(readdirSync(tmp)).toEqual([])
  })

  test('a failed dump uploads nothing and leaves nothing behind', async () => {
    const { store, calls } = memoryStore()
    const backups = createBackups({
      storage: store,
      dump: async (out) => {
        writeFileSync(out, 'half')
        throw new Error('pg_dump: connection refused')
      },
      tmpDir: tmp,
      log: () => {},
    })
    await expect(backups.create('manual')).rejects.toThrow('connection refused')
    await Bun.sleep(10)
    expect(calls).toEqual([])
    expect(readdirSync(tmp)).toEqual([])
  })

  test('a failed upload leaves nothing behind either', async () => {
    const { store } = memoryStore()
    store.uploadVerified = async () => {
      throw new Error('did not arrive whole')
    }
    const backups = createBackups({ storage: store, dump: dumpOk, tmpDir: tmp, log: () => {} })
    await expect(backups.create('manual')).rejects.toThrow('did not arrive whole')
    await Bun.sleep(10)
    expect(readdirSync(tmp)).toEqual([])
  })

  test('«daily» is not a label one can ask for (it would count as a daily copy)', async () => {
    const { store } = memoryStore()
    const backups = createBackups({ storage: store, dump: dumpOk, tmpDir: tmp, log: () => {} })
    await expect(backups.create('daily')).rejects.toThrow()
  })

  test('one at a time: two asked together run one after the other', async () => {
    const { store } = memoryStore()
    const time = clock('2026-12-25T10:00:00Z')
    let running = 0
    let most = 0
    const backups = createBackups({
      storage: store,
      tmpDir: tmp,
      now: time.now,
      log: () => {},
      dump: async (out) => {
        most = Math.max(most, ++running)
        await Bun.sleep(30)
        time.advance(1000)
        writeFileSync(out, 'x')
        running--
      },
    })
    const [a, b] = await Promise.all([backups.create('manual'), backups.create('before-reset')])
    expect(most).toBe(1)
    expect(a.name).not.toBe(b.name)
  })

  test('after one is made, the oldest beyond the limit are removed', async () => {
    const old = Array.from({ length: 20 }, (_, i) => backupName(new Date(Date.UTC(2026, 11, 1, i)), 'manual'))
    const { store, objects } = memoryStore(old)
    const backups = createBackups({ storage: store, dump: dumpOk, tmpDir: tmp, now: () => new Date('2026-12-25T10:00:00Z'), log: () => {} })
    await backups.create('manual')
    expect(objects.size).toBe(20)
    expect(objects.has(old[0])).toBe(false)
  })
})

describe('the daily copy', () => {
  test('made when due, not again until a day later (a restart does not make another)', async () => {
    const { store, objects } = memoryStore()
    const time = clock('2026-12-25T10:00:00Z')
    const backups = createBackups({ storage: store, dump: dumpOk, tmpDir: tmp, now: time.now, log: () => {} })
    await backups.tick()
    expect(objects.size).toBe(1)
    time.advance(3600_000)
    await createBackups({ storage: store, dump: dumpOk, tmpDir: tmp, now: time.now, log: () => {} }).tick()
    expect(objects.size).toBe(1)
    time.advance(23 * 3600_000)
    await backups.tick()
    expect(objects.size).toBe(2)
  })
})

describe('deleting', () => {
  test('only a copy that is there, and only copies', async () => {
    const name = backupName(new Date('2026-12-25T10:00:00Z'), 'manual')
    const { store, objects } = memoryStore([name, 'other-file'])
    const backups = createBackups({ storage: store, dump: dumpOk, tmpDir: tmp, log: () => {} })
    expect(await backups.remove(name)).toBe(true)
    expect(await backups.remove(name)).toBe(false)
    expect(await backups.remove('other-file')).toBe(false)
    expect(objects.has('other-file')).toBe(true)
  })

  test('the list only shows copies, newest first', async () => {
    const a = backupName(new Date('2026-12-24T10:00:00Z'), null)
    const b = backupName(new Date('2026-12-25T10:00:00Z'), 'manual')
    const { store } = memoryStore([a, 'notes.txt', b])
    const backups = createBackups({ storage: store, dump: dumpOk, tmpDir: tmp, log: () => {} })
    expect((await backups.list()).map((backup) => backup.name)).toEqual([b, a])
    expect(existsSync(tmp)).toBe(true)
  })
})
