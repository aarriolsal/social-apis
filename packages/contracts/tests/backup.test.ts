import { describe, expect, test } from 'bun:test'
import {
  BACKUP_NAME,
  backupLabel,
  busAccess,
  isBackupInfo,
  parseBackupReply,
  parseCreateRequest,
  parseDeleteRequest,
  type BackupInfo,
} from '../src'

const info: BackupInfo = {
  name: 'social_apis-20261225-174938-manual.dump.age',
  bytes: 10,
  created_at: '2026-12-25T17:49:38.000Z',
  label: 'manual',
}

describe('backup names', () => {
  test('daily and labelled ones, always encrypted (.age)', () => {
    expect(BACKUP_NAME.test('social_apis-20261225-174938.dump.age')).toBe(true)
    expect(BACKUP_NAME.test('social_apis-20261225-174938-before-reset.dump.age')).toBe(true)
    // Not encrypted, a path, or another file: never.
    for (const name of [
      'social_apis-20261225-174938.dump',
      '../social_apis-20261225-174938.dump.age',
      'social_apis-20261225-174938.dump.age/x',
      'social_apis-2026122-174938.dump.age',
      'social_apis-20261225-174938--x.dump.age',
      'other.dump.age',
    ])
      expect(BACKUP_NAME.test(name)).toBe(false)
  })

  test('a label from any text', () => {
    expect(backupLabel('Before reset')).toBe('before-reset')
    expect(backupLabel('database.purge')).toBe('database-purge')
    expect(backupLabel('  ¡¡ ')).toBe('')
    expect(backupLabel('x'.repeat(80))).toHaveLength(60)
    expect(backupLabel(`${'a'.repeat(59)}-b`)).toBe('a'.repeat(59))
  })
})

describe('requests and replies', () => {
  test('create: a valid label only', () => {
    expect(parseCreateRequest({ v: 1, label: 'manual' })).toEqual({ v: 1, label: 'manual' })
    for (const bad of [{ v: 1, label: '' }, { v: 1, label: 'Bad Label' }, { v: 2, label: 'manual' }, { label: 'manual' }, null])
      expect(parseCreateRequest(bad)).toBeNull()
  })

  test('delete: only a backup name (no paths, no other objects)', () => {
    expect(parseDeleteRequest({ v: 1, name: info.name })).toEqual({ v: 1, name: info.name })
    for (const name of ['../etc/passwd', 'social_apis-20261225-174938.dump', '*']) expect(parseDeleteRequest({ v: 1, name })).toBeNull()
  })

  test('replies: a checked result or an error', () => {
    expect(parseBackupReply({ ok: true, result: info }, isBackupInfo)).toEqual({ ok: true, result: info })
    expect(parseBackupReply({ ok: false, error: 'pg_dump failed' }, isBackupInfo)).toEqual({ ok: false, error: 'pg_dump failed' })
    expect(parseBackupReply({ ok: true, result: { ...info, name: 'x' } }, isBackupInfo)).toBeNull()
    expect(parseBackupReply({ ok: false }, isBackupInfo)).toBeNull()
  })
})

describe('who may ask for backups', () => {
  test('the gateway asks; the backup service answers; no network service can', () => {
    expect(busAccess('gateway').publish).toContain('rpc.backup.>')
    expect(busAccess('backup')).toMatchObject({ respond: true })
    expect(busAccess('backup').subscribe).toContain('rpc.backup.>')
    expect(busAccess('x').publish).not.toContain('rpc.backup.>')
    expect(busAccess('watchdog').publish).not.toContain('rpc.backup.>')
  })
})
