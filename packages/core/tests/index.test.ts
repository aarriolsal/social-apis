import { expect, test } from 'bun:test'
import { entriesOf, idToShortcode, isOneOf, keysOf, required, shortcodeToId } from '../src/index'

test("a post's URL code and its numeric id, both ways", () => {
  expect(shortcodeToId('B')).toBe('1')
  expect(shortcodeToId('BA')).toBe('64')
  expect(shortcodeToId('_')).toBe('63')
  expect(idToShortcode('64')).toBe('BA')
  expect(idToShortcode('0')).toBe('A')
  const big = '3141592653589793238'
  expect(shortcodeToId(idToShortcode(big) ?? '')).toBe(big)
})

test('codes and ids that are not: nothing', () => {
  expect(shortcodeToId('')).toBeNull()
  expect(shortcodeToId('no!')).toBeNull()
  expect(idToShortcode('12a')).toBeNull()
  expect(idToShortcode('')).toBeNull()
})

test('what a mapping needs: given back if there, an error naming it if not', () => {
  expect(required(0, 'likes')).toBe(0)
  expect(required('', 'text')).toBe('')
  expect(() => required(null, 'user_result.result')).toThrow("Missing in the network's answer: user_result.result")
  expect(() => required(undefined, 'tweet')).toThrow('tweet')
})

test('one of a fixed list: only its values, of the right type', () => {
  const STATES = ['ok', 'down'] as const
  expect(isOneOf(STATES, 'ok')).toBe(true)
  expect(isOneOf(STATES, 'OK')).toBe(false)
  expect(isOneOf(STATES, 1)).toBe(false)
  expect(isOneOf([1, 2], 2)).toBe(true)
})

test('the keys and entries of an object, as its own', () => {
  const LIMITS = { min: [1, 5], max: [2, 9] } as const
  expect(keysOf(LIMITS)).toEqual(['min', 'max'])
  expect(entriesOf(LIMITS)).toEqual([
    ['min', [1, 5]],
    ['max', [2, 9]],
  ])
  expect(keysOf({})).toEqual([])
})
