// The database's copies, made by the db-backup service (docker-compose.yml) in BACKUP_DIR: one
// a day, and the ones asked for from the administration (also before emptying anything).
// To ask for one, this writes .request-<id> with a label; db-backup answers .done-<id> (the
// copy's name) or .failed-<id>. They're pg_dump's custom format (pg_restore reads them):
// only the database, never the accounts' sessions (those aren't in it).

import { existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const DIR = process.env.BACKUP_DIR || null
const NAME = /^social_apis-(\d{8})-(\d{4,6})(?:-([a-z0-9-]+))?\.dump$/
const WAIT_MS = 10 * 60_000

export type Backup = {
  name: string
  bytes: number
  created_at: string
  // 'daily': db-backup's own; else why it was made ('manual', 'before-reset'…).
  label: string
}

export const backupsAvailable = () => Boolean(DIR && existsSync(DIR))

export const listBackups = (): Backup[] => {
  if (!DIR || !backupsAvailable()) return []
  return readdirSync(DIR)
    .filter((name) => NAME.test(name))
    .map((name) => {
      const stat = statSync(join(DIR, name))
      return { name, bytes: stat.size, created_at: stat.mtime.toISOString(), label: NAME.exec(name)![3] ?? 'daily' }
    })
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
}

// The path of one copy, only for a name like theirs (never outside BACKUP_DIR).
export const backupFile = (name: string) => (DIR && NAME.test(name) && existsSync(join(DIR, name)) ? join(DIR, name) : null)

export const deleteBackup = (name: string) => {
  const file = backupFile(name)
  if (file) rmSync(file)
  return Boolean(file)
}

export class BackupError extends Error {}

// Asks db-backup for a copy now and waits for it.
export const makeBackup = async (label: string): Promise<Backup> => {
  if (!DIR || !backupsAvailable()) throw new BackupError('Backups are not set up (BACKUP_DIR)')
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
  const clean = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 60)
  writeFileSync(join(DIR, `.request-${id}`), clean, { mode: 0o600 })
  const done = join(DIR, `.done-${id}`)
  const failed = join(DIR, `.failed-${id}`)
  const until = Date.now() + WAIT_MS
  while (Date.now() < until) {
    await Bun.sleep(1000)
    if (existsSync(failed)) {
      rmSync(failed, { force: true })
      throw new BackupError('The backup failed (is the database answering?)')
    }
    if (existsSync(done)) {
      const name = readFileSync(done, 'utf8').trim()
      rmSync(done, { force: true })
      const made = listBackups().find((backup) => backup.name === name)
      if (made) return made
      throw new BackupError('The backup was made but is not there')
    }
  }
  rmSync(join(DIR, `.request-${id}`), { force: true })
  throw new BackupError('The backup took too long (is the db-backup service running?)')
}
