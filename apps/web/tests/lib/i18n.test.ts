import { describe, expect, test } from 'bun:test'
import es from '../../src/locales/es.json'
import { withDom } from '../dom'

const load = withDom(() => import('../../src/lib/i18n'))

describe('i18n', () => {
  test('starts in a language of its own, and says it on the page', () => {
    const { language, LANGUAGES } = load()
    expect(LANGUAGES.map((item) => item.id)).toContain(language())
    expect(document.documentElement.lang).toBe(language())
  })

  test('textOf reads a key only known at run time', () => {
    const { textOf, language } = load()
    if (language() === 'es') expect(textOf('permissions.stats_view.label')).toBe(es.permissions.stats_view.label)
    expect(textOf('permissions.stats_view.label')).not.toBe('permissions.stats_view.label')
  })

  test('textOf gives the key, or what it is told, when the catalog has no such text', () => {
    const { textOf } = load()
    expect(textOf('admin.actions.nothing-like-this')).toBe('admin.actions.nothing-like-this')
    expect(textOf('servicesPanel.check.nothing', { defaultValue: 'nothing' })).toBe('nothing')
  })
})
