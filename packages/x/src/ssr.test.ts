import { expect, test } from 'bun:test'
import { ssrResponses } from './ssr'

test('reads the JSON answers streamed into the HTML', () => {
  const answer = { data: { search_by_raw_query: { text: 'Feliz "Navidad" </script> ñ 🎄' } } }
  // As a JS string: quotes and backslashes escaped, "<" as \x3C, a code point as \u{…}.
  const literal = JSON.stringify(JSON.stringify(answer)).slice(1, -1).replace('<', '\\x3C').replace('🎄', '\\u{1f384}')
  const html = `<script>$R[30]={kind:1,requestId:2,key:"abc{}",result:$R[31]={kind:0,value:"${literal}"}};</script><script>$R[9]={kind:0,value:"not json"}</script>`
  expect(ssrResponses(html)).toEqual([answer])
})

test('nothing in a page without them', () => {
  expect(ssrResponses('<html><body>hola</body></html>')).toEqual([])
})
