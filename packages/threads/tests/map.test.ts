import { expect, test } from 'bun:test'
import { mapSearchTags, mapUserProfile } from '../src/map'

test('mappers tolerate empty answers', () => {
  expect(mapUserProfile({ data: { user: null } })).toBeNull()
  expect(mapSearchTags({ query: 'x', response: { data: null } }).tags).toEqual([])
})
