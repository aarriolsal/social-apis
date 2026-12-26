import { describe, expect, test } from 'bun:test'
import { QUERIES } from '../src/queries'
import { POST_QUERIES } from '../src/queriesPost'
import { PROFILE_QUERIES } from '../src/queriesProfile'
import { PROFILE_TAB_QUERIES } from '../src/queriesProfileTabs'
import { SEARCH_QUERIES } from '../src/queriesSearch'

describe('QUERIES', () => {
  test('has every area, none repeated', () => {
    const areas = [PROFILE_QUERIES, PROFILE_TAB_QUERIES, POST_QUERIES, SEARCH_QUERIES]
    const names = areas.flatMap((area) => Object.keys(area))
    expect(new Set(names).size).toBe(names.length)
    expect(Object.keys(QUERIES).sort()).toEqual(names.sort())
  })

  test('each one has its operation name, a numeric doc id and providers without repeats', () => {
    for (const query of Object.values(QUERIES)) {
      expect(query.friendlyName).toMatch(/^[A-Za-z]+Query$/)
      expect(query.docId).toMatch(/^\d+$/)
      expect(new Set(query.providers).size).toBe(query.providers.length)
    }
  })
})
