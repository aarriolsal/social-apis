import { expect, test } from 'bun:test'
import en from '../../src/locales/en.json'
import es from '../../src/locales/es.json'

// Every key, as «a.b.c» (a plural's forms as one: «a.b» for a.b_one and a.b_other).
const keys = (value: unknown, prefix = ''): string[] =>
  typeof value === 'object' && value !== null
    ? Object.entries(value).flatMap(([key, item]) => keys(item, prefix ? `${prefix}.${key}` : key))
    : [prefix]

const placeholders = (value: unknown, prefix = ''): Record<string, string[]> =>
  typeof value === 'object' && value !== null
    ? Object.assign({}, ...Object.entries(value).map(([key, item]) => placeholders(item, prefix ? `${prefix}.${key}` : key)))
    : { [prefix]: [...String(value).matchAll(/{{\s*(\w+)\s*}}/g)].map((match) => match[1]).sort() }

test('locales: Spanish and English have the same texts', () => {
  expect(keys(en).sort()).toEqual(keys(es).sort())
})

test('locales: each text has the same placeholders in both', () => {
  const inEs = placeholders(es)
  const inEn = placeholders(en)
  for (const key of Object.keys(inEs)) expect({ key, names: inEn[key] }).toEqual({ key, names: inEs[key] })
})

test('locales: no text is empty', () => {
  const empty = [...keys(es), ...keys(en)].filter((key) => {
    const find = (catalog: unknown) => key.split('.').reduce<unknown>((value, part) => (value as Record<string, unknown>)?.[part], catalog)
    return find(es) === '' || find(en) === ''
  })
  expect(empty).toEqual([])
})
