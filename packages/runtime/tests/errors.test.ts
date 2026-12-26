import { expect, test } from 'bun:test'
import { errorMessage } from '../src/errors'

test('the message of an Error, or what was thrown as text', () => {
  expect(errorMessage(new Error('no'))).toBe('no')
  expect(errorMessage('plain')).toBe('plain')
  expect(errorMessage(42)).toBe('42')
})
