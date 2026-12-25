import { describe, expect, test } from 'bun:test'
import { NETWORK_APIS } from '@social-apis/networks'
import { endpointMatcher } from '../src/appConfig'

describe('a request is its catalog endpoint', () => {
  const match = endpointMatcher(NETWORK_APIS)

  test('with parameters, and fixed parts before them', () => {
    expect(match('x', '/users/NASA/timeline')).toBe('/users/:username/timeline')
    expect(match('x', '/search/users')).toBe('/search/users')
    expect(match('x', '/search')).toBe('/search')
    expect(match('tiktok', '/videos/1/comments/2/replies')).toBe('/videos/:id/comments/:comment/replies')
    expect(match('telegram', '/channels/durov/posts/5/')).toBe('/channels/:username/posts/:id')
  })

  test('nothing for what isn’t in the catalog', () => {
    expect(match('x', '/nothing/here')).toBeNull()
    expect(match('nowhere', '/users/a')).toBeNull()
  })
})
