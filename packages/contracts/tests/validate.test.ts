import { expect, test } from 'bun:test'
import { parseJson } from '../src'

test('a body that is not JSON is null', () => {
  expect(parseJson('{oops')).toBeNull()
  expect(parseJson(new TextEncoder().encode('{"a":1}'))).toEqual({ a: 1 })
})
