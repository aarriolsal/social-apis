import { describe, expect, test } from 'bun:test'
import {
  languageName,
  LONG_CURSOR_PATTERN,
  mediaIndex,
  PERIOD_OPTIONS,
  placeName,
  postId,
  subtitleLanguage,
  username,
} from '../src/apiParams'

describe('the parameters X endpoints share', () => {
  test('names a place and a language in Spanish, capitalized', () => {
    expect(placeName('es')).toBe('España')
    expect(languageName('en')).toBe('Inglés')
  })

  test('check what they are given', () => {
    expect(username.parse('NASA')).toEqual({ value: 'NASA' })
    expect('error' in username.parse('no valid')).toBe(true)
    expect('error' in postId('1').parse('abc')).toBe(true)
    expect(postId('1').parse('123')).toEqual({ value: '123' })
    expect(mediaIndex.parse(undefined)).toEqual({ value: 0 })
    expect(subtitleLanguage.parse('pt-BR')).toEqual({ value: 'pt-BR' })
    expect('error' in subtitleLanguage.parse('not_a_language')).toBe(true)
  })

  test('the periods and the long cursors of logged-in timelines', () => {
    expect(PERIOD_OPTIONS.map((option) => option.value)).toEqual(['day', 'week', 'month'])
    expect(LONG_CURSOR_PATTERN.test('a'.repeat(400))).toBe(true)
    expect(LONG_CURSOR_PATTERN.test('a b')).toBe(false)
  })
})
