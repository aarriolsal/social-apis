import { expect, test } from 'bun:test'
import { mapSearchTags, mapUserProfile } from '../src/map'

test('mappers tolerate empty answers', () => {
  expect(mapUserProfile({ data: { user: null } } as never)).toBeNull()
  expect(mapSearchTags({ query: 'x', response: { data: null } as never }).tags).toEqual([])
})
