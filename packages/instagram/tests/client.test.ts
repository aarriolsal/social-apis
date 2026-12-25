import { describe, expect, test } from 'bun:test'
import { extractResults } from '../src/client'

describe('extractResults', () => {
  const block = (name: string, result: unknown) =>
    `<script>requireLazy(function(){["RelayPrefetchedStreamCache","next",[],["adp_${name}RelayPreloader_6b29abc",${JSON.stringify({ __bbox: { complete: true, result } })}]]})</script>`

  test('reads every embedded query result by name', () => {
    const html =
      '<html>' +
      block('PolarisLoggedOutPopularSearchPageQuery', { data: { a: 'text with "quotes", } and ]' } }) +
      block('OtherQuery', { data: { b: [1, { c: null }] } }) +
      '</html>'
    expect(extractResults(html)).toEqual({
      PolarisLoggedOutPopularSearchPageQuery: { data: { a: 'text with "quotes", } and ]' } },
      OtherQuery: { data: { b: [1, { c: null }] } },
    })
  })

  test('returns nothing for a page without data', () => {
    expect(extractResults('<html><body>Not found</body></html>')).toEqual({})
  })
})
