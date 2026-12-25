// The backup service's requests on the bus: make a copy of the database now, delete one.
// Version 1. Copies are listed and downloaded from storage directly (read only); making and
// deleting them is only the backup service's.

import { isCount, isDate, isObject, isText } from './validate'

export const BACKUP_VERSION = 1

// social_apis-20261225-174938[-label].dump.age: when it was made and why (no label: the daily one).
export const BACKUP_NAME = /^social_apis-(\d{8})-(\d{6})(?:-([a-z0-9][a-z0-9-]{0,59}))?\.dump\.age$/
export const BACKUP_LABEL = /^[a-z0-9][a-z0-9-]{0,59}$/

export type BackupInfo = { name: string; bytes: number; created_at: string; label: string }

// The daily copies have no label of their own.
export const DAILY = 'daily'

const pad = (value: number) => String(value).padStart(2, '0')

export const backupName = (at: Date, label: string | null) =>
  `social_apis-${at.getUTCFullYear()}${pad(at.getUTCMonth() + 1)}${pad(at.getUTCDate())}-${pad(at.getUTCHours())}${pad(at.getUTCMinutes())}${pad(at.getUTCSeconds())}${label ? `-${label}` : ''}.dump.age`

export const parseBackup = (name: string, bytes: number): BackupInfo | null => {
  const match = BACKUP_NAME.exec(name)
  if (!match) return null
  const [, day, time, label] = match
  const created = new Date(
    Date.UTC(+day.slice(0, 4), +day.slice(4, 6) - 1, +day.slice(6, 8), +time.slice(0, 2), +time.slice(2, 4), +time.slice(4, 6)),
  )
  // A date that doesn't exist (month 13…) would roll over: only one written back the same.
  if (Number.isNaN(created.getTime()) || backupName(created, label ?? null) !== name) return null
  return { name, bytes, created_at: created.toISOString(), label: label ?? DAILY }
}

export type BackupCreateRequest = { v: typeof BACKUP_VERSION; label: string }
export type BackupDeleteRequest = { v: typeof BACKUP_VERSION; name: string }
export type BackupReply<T> = { ok: true; result: T } | { ok: false; error: string }

// A label for a copy from any text ('Before reset' → 'before-reset'); '' if nothing is left.
export const backupLabel = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '')

export const isBackupInfo = (value: unknown): value is BackupInfo =>
  isObject(value) &&
  isText(value.name, 120) &&
  BACKUP_NAME.test(value.name) &&
  isCount(value.bytes) &&
  isDate(value.created_at) &&
  isText(value.label, 60)

export const parseCreateRequest = (value: unknown): BackupCreateRequest | null =>
  isObject(value) && value.v === BACKUP_VERSION && typeof value.label === 'string' && BACKUP_LABEL.test(value.label)
    ? { v: BACKUP_VERSION, label: value.label }
    : null

export const parseDeleteRequest = (value: unknown): BackupDeleteRequest | null =>
  isObject(value) && value.v === BACKUP_VERSION && typeof value.name === 'string' && BACKUP_NAME.test(value.name)
    ? { v: BACKUP_VERSION, name: value.name }
    : null

// An answer from the backup service, its result checked with `isResult`.
export const parseBackupReply = <T>(value: unknown, isResult: (result: unknown) => result is T): BackupReply<T> | null => {
  if (!isObject(value)) return null
  if (value.ok === true && isResult(value.result)) return { ok: true, result: value.result }
  if (value.ok === false && isText(value.error, 300)) return { ok: false, error: value.error }
  return null
}
