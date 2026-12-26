import { expect, test } from 'bun:test'
import { resolveXInput, resolveXLink } from '../../../src/networks/x/links'

test('an x.com or twitter.com link opens its page here; others are not X’s', () => {
  expect(resolveXLink('https://x.com/NASA/status/123')).toBe('/x/status/123')
  expect(resolveXLink('https://x.com/i/status/123')).toBe('/x/status/123')
  expect(resolveXLink('https://x.com/i/web/status/99')).toBe('/x/status/99')
  expect(resolveXLink('https://x.com/i/communities/42')).toBe('/x/communities/42')
  expect(resolveXLink('https://x.com/i/broadcasts/1ABCdefGH')).toBe('/x/broadcasts/1ABCdefGH')
  expect(resolveXLink('https://x.com/i/spaces/1ABCdefGHij/peek')).toBe('/x/spaces/1ABCdefGHij')
  expect(resolveXLink('https://x.com/explore/tabs/trending')).toBe('/x/trending')
  expect(resolveXLink('https://x.com/i/trends')).toBe('/x/trending')
  expect(resolveXLink('https://twitter.com/NASA')).toBe('/x/@NASA')
  expect(resolveXLink('https://x.com/NASA/highlights')).toBe('/x/@NASA?tab=highlights')
  expect(resolveXLink('https://x.com/home')).toBeNull()
  expect(resolveXLink('https://x.com/i/communities/abc')).toBeNull()
  expect(resolveXLink('https://x.com/i/broadcasts/short')).toBeNull()
  expect(resolveXLink('https://example.com/NASA')).toBeNull()
})

test('typed text: a link, @user, a post id, or X’s search', () => {
  expect(resolveXInput('  ')).toBeNull()
  expect(resolveXInput('@NASA')).toBe('/x/@NASA')
  expect(resolveXInput('1234567890123')).toBe('/x/status/1234567890123')
  expect(resolveXInput('la luna')).toBe('/x/search?q=la%20luna')
})
