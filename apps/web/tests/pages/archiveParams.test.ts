import { expect, test } from 'bun:test'
import { withDom } from '../dom'

const load = withDom(() => import('../../src/pages/archiveParams'))

test('the chosen hashtags come from ?hashtag=a,b, and none when it is empty', () => {
  const { tagsOf } = load()
  expect(tagsOf(new URLSearchParams('hashtag=moon,mars'))).toEqual(['moon', 'mars'])
  expect(tagsOf(new URLSearchParams(''))).toEqual([])
})

test('the badge counts each filter in use and each hashtag', () => {
  const { filterCount } = load()
  expect(filterCount(new URLSearchParams('q=nasa'))).toBe(0)
  expect(filterCount(new URLSearchParams('network=x&media=1&hashtag=moon,mars&hashtag_mode=all'))).toBe(4)
})

test('with fewer than two hashtags the match mode goes; with none, the hashtag too', () => {
  const { withTags } = load()
  expect(withTags(['moon', 'mars'])).toEqual({ hashtag: 'moon,mars' })
  expect(withTags(['moon'])).toEqual({ hashtag: 'moon', hashtag_mode: null })
  expect(withTags([])).toEqual({ hashtag: null, hashtag_mode: null })
})
