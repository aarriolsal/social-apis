import { expect, test } from 'bun:test'
import { idToShortcode, shortcodeToId } from '@social-apis/core'
import { popularSlug, toShortcode } from '../src/fetch'

test('shortcodes and ids convert both ways', () => {
  expect(shortcodeToId('DhGSoV5DadM')).toBe('4055010451615754060')
  expect(idToShortcode('4055010451615754060')).toBe('DhGSoV5DadM')
  expect(toShortcode('4055010451615754060')).toBe('DhGSoV5DadM')
  expect(toShortcode('../x')).toBeNull()
})

test('popular keywords become URL slugs', () => {
  expect(popularSlug(' Inteligencia Artificial ')).toBe('inteligencia-artificial')
  expect(popularSlug('#OTAN')).toBe('otan')
})
