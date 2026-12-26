import { expect, test } from 'bun:test'
import { playerTime } from '../../src/lib/playerTime'

test('a video’s time: minutes and seconds, hours when there are', () => {
  expect(playerTime(7.9)).toBe('0:07')
  expect(playerTime(205)).toBe('3:25')
  expect(playerTime(3729)).toBe('1:02:09')
  expect(playerTime(Number.NaN)).toBe('0:00')
  expect(playerTime(Infinity)).toBe('0:00')
})
