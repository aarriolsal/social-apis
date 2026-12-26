import { expect, test } from 'bun:test'
import { TRENDING_CATEGORIES } from '../src/categories'
import { mapTrending, mapTrendingCategories, mapTrendingPlaces, mapTrends } from '../src/mapTrending'

test('mapTrending: what was asked, and no next page when it brings no posts', () => {
  expect(mapTrending({ period: 'day', language: 'es', data: {} })).toEqual({
    period: 'day',
    language: 'es',
    place: null,
    topic: null,
    category: null,
    posts: [],
    next_cursor: null,
  })
})

test('mapTrends: topics without repeats, and which categories X has now', () => {
  const [first] = TRENDING_CATEGORIES
  const result = mapTrends({ topics: ['a', 'b', 'a'], categories: [{ id: first.id, name: first.name }] })
  expect(result.topics).toEqual(['a', 'b'])
  expect(result.categories[0]).toEqual({ id: first.id, name: first.name, known: true })
  expect(result.categories.filter((category) => category.known)).toHaveLength(1)
})

test('the categories and places, by name', () => {
  expect(mapTrendingCategories().categories).toHaveLength(TRENDING_CATEGORIES.length)
  expect(mapTrendingPlaces('es').places.length).toBeGreaterThan(0)
})
