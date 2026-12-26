import { expect, test } from 'bun:test'
import { resolveTikTokInput, resolveTikTokLink } from '../../../src/networks/tiktok/links'

test('a tiktok.com link opens its page here', () => {
  expect(resolveTikTokLink('https://www.tiktok.com/')).toBe('/tiktok')
  expect(resolveTikTokLink('https://www.tiktok.com/@nasa')).toBe('/tiktok/@nasa')
  expect(resolveTikTokLink('https://www.tiktok.com/@nasa/video/7722')).toBe('/tiktok/video/7722')
  expect(resolveTikTokLink('https://www.tiktok.com/@nasa/photo/77')).toBe('/tiktok/video/77')
  expect(resolveTikTokLink('https://www.tiktok.com/explore')).toBe('/tiktok/explore')
  expect(resolveTikTokLink('https://www.tiktok.com/live')).toBe('/tiktok/live')
  expect(resolveTikTokLink('https://www.tiktok.com/tag/luna%20llena')).toBe('/tiktok/search?q=%23luna%20llena')
  expect(resolveTikTokLink('https://www.tiktok.com/search?q=luna')).toBe('/tiktok/search?q=luna')
  expect(resolveTikTokLink('https://www.tiktok.com/@bad!name')).toBeNull()
  expect(resolveTikTokLink('https://www.tiktok.com/search')).toBeNull()
  expect(resolveTikTokLink('https://www.tiktok.com/tag')).toBeNull()
  expect(resolveTikTokLink('https://www.tiktok.com/other')).toBeNull()
  expect(resolveTikTokLink('https://example.com/@nasa')).toBeNull()
})

test('typed text: a link, @user, a video id, or TikTok’s search', () => {
  expect(resolveTikTokInput('')).toBeNull()
  expect(resolveTikTokInput('@nasa')).toBe('/tiktok/@nasa')
  expect(resolveTikTokInput('7722259756647288077')).toBe('/tiktok/video/7722259756647288077')
  expect(resolveTikTokInput('gatos')).toBe('/tiktok/search?q=gatos')
})
