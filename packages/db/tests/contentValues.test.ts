import { expect, test } from 'bun:test'
import { count, date, num } from '../src/contentValues'

test('figures from raw queries: strings to numbers, nothing stays nothing', () => {
  expect(num('12')).toBe(12)
  expect(num(null)).toBeNull()
  expect(num(undefined)).toBeNull()
})

test('counts are whole and finite, or nothing', () => {
  expect(count(12.6)).toBe(13)
  expect(count(Number.NaN)).toBeNull()
  expect(count(Number.POSITIVE_INFINITY)).toBeNull()
  expect(count(null)).toBeNull()
})

test('dates as ISO text; one that is not a date is nothing', () => {
  expect(date('2026-12-11T10:00:00+01:00')).toBe('2026-12-11T09:00:00.000Z')
  expect(date('ayer')).toBeNull()
  expect(date('')).toBeNull()
  expect(date(null)).toBeNull()
})
