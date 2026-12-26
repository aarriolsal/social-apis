import { expect, test } from 'bun:test'
import { backgroundUrl, dom, httpUrl, parseCount, richText, seconds, styleNumber, text } from '../src/mapHtml'

test('parseCount', () => {
  expect([parseCount('9 642 222'), parseCount('9.64M'), parseCount('4.25K'), parseCount('1,234'), parseCount('x')]).toEqual([
    9_642_222,
    9_640_000,
    4_250,
    1_234,
    null,
  ])
})

test('text: without extra spaces, null when empty', () => {
  const root = dom('<p>  hola \n  mundo </p><i></i>')
  expect(text(root.querySelector('p'))).toBe('hola mundo')
  expect(text(root.querySelector('i'))).toBeNull()
  expect(text(null)).toBeNull()
})

test('httpUrl: only web addresses', () => {
  expect(httpUrl('https://t.me/a')).toBe('https://t.me/a')
  expect(httpUrl('javascript:alert(1)')).toBeNull()
  expect(httpUrl(null)).toBeNull()
})

test('richText: line breaks, emoji, and the links whose text is not their address', () => {
  const root = dom(
    '<div>Hola <i class="emoji"><b>😀</b></i><br/><a href="https://example.com/a">esto</a> <a href="https://example.com/b">https://example.com/b</a></div>',
  )
  const rich = richText(root.querySelector('div'))
  expect(rich.text).toBe('Hola 😀\nesto https://example.com/b')
  expect(rich.links).toEqual([{ text: 'esto', url: 'https://example.com/a' }])
})

test('seconds, and the numbers and image of a style', () => {
  expect([seconds('0:42'), seconds('1:02:03'), seconds('x:1'), seconds(null)]).toEqual([42, 3723, null, null])
  const element = dom(`<a style="width:500px;background-image:url('//cdn/a.jpg')"></a>`).querySelector('a')
  expect(styleNumber(element, 'width')).toEqual({ value: 500, unit: 'px' })
  expect(styleNumber(element, 'height')).toBeNull()
  expect(backgroundUrl(element)).toBe('https://cdn/a.jpg')
})
