// The database's copies. The backup service (apps/backup) makes and deletes them, asked over
// the bus; they're listed and downloaded here straight from storage (Garage) with the
// gateway's own key, which can only read. Each copy is pg_dump's custom format encrypted with
// age: restoring one needs the private key, which isn't on this server.

import {
  backupLabel,
  BACKUP_VERSION,
  DAILY,
  isBackupInfo,
  parseBackup,
  parseBackupReply,
  subjects,
  type BackupInfo,
} from '@social-apis/contracts'
import type { Bus } from '@social-apis/service-kit'
import { storageFromEnv, type Storage } from '@social-apis/storage'
import { BACKUPS_BUCKET } from '@social-apis/storage/access'

export type Backup = BackupInfo

export class BackupError extends Error {}

// A copy of a big database takes a while: the backup service answers once it's checked.
const MAKE_WAIT_MS = 10 * 60_000
const DELETE_WAIT_MS = 30_000

const message = (error: unknown) => (error instanceof Error ? error.message : String(error))

export const createBackupClient = ({
  bus,
  storage,
}: {
  bus: Pick<Bus, 'request' | 'connected'> | null
  storage: Pick<Storage, 'list' | 'exists' | 'stream'> | null
}) => {
  const ask = async <T>(subject: string, data: unknown, isResult: (value: unknown) => value is T, timeoutMs: number) => {
    if (!bus?.connected()) throw new BackupError('The backup service cannot be reached (the bus is not connected)')
    const answer = await bus.request(subject, data, timeoutMs).catch((error: unknown) => {
      throw new BackupError(`The backup service did not answer (${message(error)})`)
    })
    const reply = parseBackupReply(answer, isResult)
    if (!reply) throw new BackupError('The backup service answered something unexpected')
    if ('error' in reply) throw new BackupError(reply.error)
    return reply.result
  }

  return {
    available: () => Boolean(bus && storage),
    // Newest first; only what is a copy.
    list: async (): Promise<Backup[]> =>
      storage
        ? (await storage.list())
            .flatMap((object) => parseBackup(object.key, object.bytes) ?? [])
            .sort((a, b) => b.created_at.localeCompare(a.created_at))
        : [],
    // One copy's content: only for a copy's name, and only if it's there.
    open: async (name: string) => (storage && parseBackup(name, 0) && (await storage.exists(name)) ? storage.stream(name) : null),
    make: (label: string) => {
      const clean = backupLabel(label)
      if (!clean || clean === DAILY) throw new BackupError(`Not a label for a copy: ${label}`)
      return ask(subjects.backupCreate, { v: BACKUP_VERSION, label: clean }, isBackupInfo, MAKE_WAIT_MS)
    },
    // Whether it was there (and so deleted).
    remove: (name: string) =>
      ask(subjects.backupDelete, { v: BACKUP_VERSION, name }, (value): value is boolean => typeof value === 'boolean', DELETE_WAIT_MS),
  }
}

let client = createBackupClient({ bus: null, storage: null })

// Called once the gateway has its bus (index.ts); storage from S3_* (none: no copies here).
export const connectBackups = (bus: Bus | null) => {
  client = createBackupClient({ bus, storage: storageFromEnv(BACKUPS_BUCKET) })
}

export const backupsAvailable = () => client.available()
export const listBackups = () => client.list()
export const openBackup = (name: string) => client.open(name)
export const makeBackup = async (label: string) => client.make(label)
export const deleteBackup = (name: string) => client.remove(name)
