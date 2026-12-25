// The copies' names (when and why each was made: the storage's dates can't be trusted to
// survive a move), which ones to keep and when the daily one is due. Pure.

import { backupName, DAILY, parseBackup, type BackupInfo } from '@social-apis/contracts'

export { backupName, DAILY, parseBackup }

// The last 14 daily copies and the last 20 of the others (manual, before deleting…).
export const KEEP = { daily: 14, labelled: 20 }
export const DAY_MS = 24 * 3600_000

// Newest first.
export const byDate = (backups: BackupInfo[]) => [...backups].sort((a, b) => b.created_at.localeCompare(a.created_at))

// The copies beyond what's kept, oldest ones, each kind counted apart.
export const toPrune = (backups: BackupInfo[], keep = KEEP) => {
  const sorted = byDate(backups)
  return [
    ...sorted.filter((backup) => backup.label === DAILY).slice(keep.daily),
    ...sorted.filter((backup) => backup.label !== DAILY).slice(keep.labelled),
  ].map((backup) => backup.name)
}

// Whether the daily copy is due: none yet, or the last one a day old. From the stored copies,
// so a restart doesn't make one more.
export const dailyDue = (backups: BackupInfo[], now: Date) => {
  const last = byDate(backups).find((backup) => backup.label === DAILY)
  return !last || now.getTime() - Date.parse(last.created_at) >= DAY_MS
}

// A copy made before encrypting (the old db-backup's, local): its name once encrypted, with
// the time always in seconds (some old ones only had minutes).
const LEGACY = /^social_apis-(\d{8})-(\d{4}|\d{6})(?:-([a-z0-9][a-z0-9-]{0,59}))?\.dump$/
export const legacyName = (name: string) => {
  const match = LEGACY.exec(name)
  if (!match) return null
  const [, day, time, label] = match
  return `social_apis-${day}-${time.padEnd(6, '0')}${label ? `-${label}` : ''}.dump.age`
}
