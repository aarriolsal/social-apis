import { expect, test } from 'bun:test'
import { toPostId } from '../src/fetch'

test('toPostId reads post codes and ids', () => {
  expect(toPostId('1234')).toBe('1234')
  expect(toPostId('B')).toBe('1')
  expect(toPostId('no/valid')).toBeNull()
})
