import { describe, expect, test } from 'bun:test'
import type { StoredObject } from '@social-apis/storage'
import { BackupError, createBackupClient } from '../src/backups'

const NAME = 'social_apis-20261225-100000-manual.dump.age'
const OLDER = 'social_apis-20261224-100000.dump.age'

const storage = (keys: string[]) => ({
  list: async () => keys.map((key): StoredObject => ({ key, bytes: 10, modified: '' })),
  exists: async (key: string) => keys.includes(key),
  stream: (key: string) => new Blob([key]).stream(),
})

const bus = (answer: (subject: string, data: unknown) => unknown, connected = true) => {
  const sent: [string, unknown][] = []
  return {
    sent,
    connected: () => connected,
    request: async (subject: string, data: unknown) => {
      sent.push([subject, data])
      return answer(subject, data)
    },
  }
}

describe('the gateway’s backups', () => {
  test('listed from storage: only copies, newest first', async () => {
    const client = createBackupClient({ bus: null, storage: storage([OLDER, 'notes.txt', NAME]) })
    expect((await client.list()).map((backup) => backup.name)).toEqual([NAME, OLDER])
  })

  test('opened only by a copy’s name that is there (no paths, no other objects)', async () => {
    const client = createBackupClient({ bus: null, storage: storage([NAME, 'notes.txt']) })
    expect(await client.open(NAME)).not.toBeNull()
    expect(await client.open('notes.txt')).toBeNull()
    expect(await client.open('../social_apis-20261225-100000-manual.dump.age')).toBeNull()
    expect(await client.open(OLDER)).toBeNull()
  })

  test('making one: asked to the backup service with a clean label, its answer checked', async () => {
    const made = { name: NAME, bytes: 10, created_at: '2026-12-25T10:00:00.000Z', label: 'before-purge' }
    const fake = bus(() => ({ ok: true, result: made }))
    const client = createBackupClient({ bus: fake, storage: storage([]) })
    expect(await client.make('before-database.purge')).toEqual(made)
    expect(fake.sent).toEqual([['rpc.backup.create', { v: 1, label: 'before-database-purge' }]])
  })

  test('its refusal, a strange answer, silence or no bus: a BackupError saying which', async () => {
    const cases: [ReturnType<typeof bus>, RegExp][] = [
      [bus(() => ({ ok: false, error: 'pg_dump failed (1): connection refused' })), /pg_dump failed/],
      [bus(() => ({ ok: true, result: { name: 'x' } })), /unexpected/],
      [
        bus(() => {
          throw new Error('TIMEOUT')
        }),
        /did not answer \(TIMEOUT\)/,
      ],
      [bus(() => null, false), /cannot be reached/],
    ]
    for (const [fake, error] of cases) {
      const client = createBackupClient({ bus: fake, storage: storage([]) })
      await expect(client.make('manual')).rejects.toThrow(error)
      await expect(client.make('manual')).rejects.toBeInstanceOf(BackupError)
    }
  })

  test('«daily» or an empty label are not asked for', async () => {
    const fake = bus(() => ({ ok: true, result: true }))
    const client = createBackupClient({ bus: fake, storage: storage([]) })
    expect(() => client.make('daily')).toThrow(BackupError)
    expect(() => client.make('¡¡')).toThrow(BackupError)
    expect(fake.sent).toEqual([])
  })

  test('deleting: asked to the backup service, which says whether it was there', async () => {
    const fake = bus((_, data) => ({ ok: true, result: (data as { name: string }).name === NAME }))
    const client = createBackupClient({ bus: fake, storage: storage([NAME]) })
    expect(await client.remove(NAME)).toBe(true)
    expect(await client.remove(OLDER)).toBe(false)
  })

  test('without storage or bus: not available, nothing listed', async () => {
    const client = createBackupClient({ bus: null, storage: null })
    expect(client.available()).toBe(false)
    expect(await client.list()).toEqual([])
  })
})
