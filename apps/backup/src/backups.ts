// What the backup service does: makes a copy (dump → encrypt → upload → check), keeps only the
// last ones and makes the daily one when it's due. Storage and the dump come from outside, so
// it's tested without a database or Garage.

import { rmSync } from 'node:fs'
import { join } from 'node:path'
import type { BackupInfo } from '@social-apis/contracts'
import type { Storage } from '@social-apis/storage'
import { backupName, byDate, DAILY, dailyDue, parseBackup, toPrune } from './names'
import { errorMessage, log as rootLog } from '@social-apis/runtime'

export type Dump = (out: string) => Promise<void>
export type BackupStore = Pick<Storage, 'list' | 'uploadVerified' | 'remove' | 'exists'>

export class BackupError extends Error {}

export const createBackups = ({
  storage,
  dump,
  tmpDir,
  now = () => new Date(),
  log = (line: string) => rootLog.info(line),
}: {
  storage: BackupStore
  dump: Dump
  tmpDir: string
  now?: () => Date
  log?: (line: string) => void
}) => {
  // One thing at a time: a copy asked for while the daily one runs waits for it.
  let queue: Promise<unknown> = Promise.resolve()
  const serial = <T>(work: () => Promise<T>): Promise<T> => {
    const run = queue.then(work, work)
    queue = run.catch(() => {})
    return run
  }

  const list = async (): Promise<BackupInfo[]> =>
    byDate((await storage.list()).flatMap((object) => parseBackup(object.key, object.bytes) ?? []))

  const prune = async () => {
    for (const name of toPrune(await list())) {
      await storage.remove(name)
      log(`Backup removed (kept only the latest): ${name}`)
    }
  }

  const make = async (label: string | null) => {
    if (label === DAILY) throw new BackupError(`"${DAILY}" is the daily copies' own label`)
    const name = backupName(now(), label)
    const partial = join(tmpDir, `.partial-${name}`)
    try {
      await dump(partial)
      const { bytes } = await storage.uploadVerified(name, partial)
      log(`Backup done: ${name} (${bytes} bytes, checked)`)
      await prune().catch((error: unknown) => log(`Could not remove old backups: ${errorMessage(error)}`))
      const made = parseBackup(name, bytes)
      if (!made) throw new Error(`A backup name that can't be read back: ${name}`)
      return made
    } finally {
      // Encrypted, but still not left behind.
      rmSync(partial, { force: true })
    }
  }

  return {
    list,
    prune: () => serial(prune),
    create: (label: string | null) => serial(() => make(label)),
    remove: (name: string) =>
      serial(async () => {
        if (!parseBackup(name, 0) || !(await storage.exists(name))) return false
        await storage.remove(name)
        log(`Backup deleted: ${name}`)
        return true
      }),
    // The daily copy, if it's due (asked every minute: a failed one is tried again then).
    tick: () =>
      serial(async () => {
        if (dailyDue(await list(), now())) await make(null)
      }),
  }
}

export type Backups = ReturnType<typeof createBackups>
