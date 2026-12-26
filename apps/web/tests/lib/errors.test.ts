import { expect, test } from 'bun:test'
import { errorMessage } from '../../src/lib/errors'

test('the message of an Error, or what was thrown as text', () => {
  expect(errorMessage(new Error('no'))).toBe('no')
  expect(errorMessage('plain')).toBe('plain')
})
