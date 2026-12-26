import { expect, test } from 'bun:test'
import { popularSlug, resolveInstagramInput, resolveInstagramLink } from '../../../src/networks/instagram/links'

test('a keyword as Instagram writes it in its /popular/ links', () => {
  expect(popularSlug(' #La_Luna  llena ')).toBe('la-luna-llena')
})

test('an Instagram link opens its page here', () => {
  expect(resolveInstagramLink('https://www.instagram.com/p/ABC/')).toBe('/instagram/p/ABC')
  expect(resolveInstagramLink('https://www.instagram.com/reel/ABC')).toBe('/instagram/p/ABC')
  expect(resolveInstagramLink('https://www.instagram.com/nasa/p/XYZ/')).toBe('/instagram/p/XYZ')
  expect(resolveInstagramLink('https://www.instagram.com/explore/locations/123/madrid')).toBe('/instagram/locations/123')
  expect(resolveInstagramLink('https://www.instagram.com/popular/la-luna/')).toBe('/instagram/popular/la-luna')
  expect(resolveInstagramLink('https://www.instagram.com/explore/tags/La_Luna/')).toBe('/instagram/popular/la-luna')
  expect(resolveInstagramLink('https://www.instagram.com/nasa/')).toBe('/instagram/@nasa')
  expect(resolveInstagramLink('https://www.instagram.com/accounts/login')).toBeNull()
  expect(resolveInstagramLink('https://www.instagram.com/explore/locations/abc')).toBeNull()
  expect(resolveInstagramLink('https://www.instagram.com/')).toBeNull()
  expect(resolveInstagramLink('https://example.com/nasa')).toBeNull()
})

test('typed text: a link, @user, or Instagram’s search', () => {
  expect(resolveInstagramInput(' ')).toBeNull()
  expect(resolveInstagramInput('@nasa')).toBe('/instagram/@nasa')
  expect(resolveInstagramInput('gatos')).toBe('/instagram/search?q=gatos')
})
