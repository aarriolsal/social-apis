import { describe, expect, test } from 'bun:test'
import { isBackupInfo, type BackupInfo } from '@social-apis/contracts'
import { backupName, dailyDue, DAY_MS, legacyName, parseBackup, toPrune } from '../src/names'

const at = new Date('2026-12-25T07:05:09Z')

describe('names', () => {
  test('when (UTC) and why', () => {
    expect(backupName(at, null)).toBe('social_apis-20261225-070509.dump.age')
    expect(backupName(at, 'before-reset')).toBe('social_apis-20261225-070509-before-reset.dump.age')
  })

  test('read back to what was written, valid for the bus', () => {
    const info = parseBackup(backupName(at, 'manual'), 42)!
    expect(info).toEqual({ name: 'social_apis-20261225-070509-manual.dump.age', bytes: 42, created_at: at.toISOString(), label: 'manual' })
    expect(isBackupInfo(info)).toBe(true)
    expect(parseBackup(backupName(at, null), 1)?.label).toBe('daily')
  })

  test('anything else is not a copy', () => {
    expect(parseBackup('notes.txt', 1)).toBeNull()
    expect(parseBackup('social_apis-20261325-070509.dump.age', 1)).toBeNull()
    expect(parseBackup('social_apis-20260230-070509.dump.age', 1)).toBeNull()
    expect(parseBackup('social_apis-20261225-250000.dump.age', 1)).toBeNull()
  })

  test('old local copies: encrypted name, time in seconds', () => {
    expect(legacyName('social_apis-20261223-1208.dump')).toBe('social_apis-20261223-120800.dump.age')
    expect(legacyName('social_apis-20261225-164530-manual.dump')).toBe('social_apis-20261225-164530-manual.dump.age')
    expect(legacyName('.request-abc')).toBeNull()
    expect(legacyName('social_apis-20261225-164530.dump.age')).toBeNull()
  })
})

const copy = (hoursAgo: number, label = 'daily'): BackupInfo => {
  const created = new Date(at.getTime() - hoursAgo * 3600_000)
  return { ...parseBackup(backupName(created, label === 'daily' ? null : label), 1)! }
}

describe('what is kept', () => {
  test('the last 14 daily and the last 20 others, each counted apart', () => {
    const daily = Array.from({ length: 16 }, (_, i) => copy(i * 24))
    const manual = Array.from({ length: 22 }, (_, i) => copy(i + 0.5, 'manual'))
    const pruned = toPrune([...manual, ...daily])
    expect(pruned).toEqual([daily[14].name, daily[15].name, manual[20].name, manual[21].name])
  })

  test('nothing when under the limits', () => {
    expect(toPrune([copy(1), copy(2, 'manual')])).toEqual([])
  })
})

describe('the daily copy', () => {
  test('due with none, or once the last daily is a day old (others do not count)', () => {
    expect(dailyDue([], at)).toBe(true)
    expect(dailyDue([copy(1, 'manual')], at)).toBe(true)
    expect(dailyDue([copy(23)], at)).toBe(false)
    expect(dailyDue([copy(24)], at)).toBe(true)
    expect(dailyDue([copy(30), copy(2)], new Date(at.getTime() + DAY_MS - 2 * 3600_000 - 1))).toBe(false)
  })
})
