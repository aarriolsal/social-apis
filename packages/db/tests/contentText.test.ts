import { expect, test } from 'bun:test'
import { extractHashtags, extractLinks, extractMentions, normalizeTag } from '../src/contentText'

test('hashtags: any alphabet, without accents or case, not inside words or links', () => {
  expect(extractHashtags('Hola #OTAN y #Otán, #España #日本 #1no a#b https://x.com/#frag')).toEqual(['otan', 'espana', '日本'])
  expect(normalizeTag('#Málaga')).toBe('malaga')
})

test('mentions and links', () => {
  expect(extractMentions('con @midudev y @nasa.es, no ana@mail.com')).toEqual(['midudev', 'nasa.es'])
  expect(extractLinks('mira https://www.Example.com/a?b=1). y http://t.me/x')).toEqual([
    { url: 'https://www.Example.com/a?b=1', domain: 'example.com' },
    { url: 'http://t.me/x', domain: 't.me' },
  ])
})
