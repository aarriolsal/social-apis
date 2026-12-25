import { expect, test } from 'bun:test'
import { PERMISSIONS, ROLE_ID } from '@social-apis/core'
import es from '../../src/locales/es.json'
import en from '../../src/locales/en.json'
import { requiredBy, roleIdOf } from '../../src/lib/roleRules'

test('every permission has its name and what it allows, in both languages', () => {
  for (const locale of [es, en] as { permissions: Record<string, { label?: string; note?: string }> }[])
    for (const permission of PERMISSIONS) {
      const texts = locale.permissions[permission.id.replace(/\./g, '_')]
      expect({ id: permission.id, label: Boolean(texts?.label), note: Boolean(texts?.note) }).toEqual({
        id: permission.id,
        label: true,
        note: true,
      })
    }
})

test('a permission that another one needs says which', () => {
  const by = requiredBy(['admin.database.destructive', 'collect.manage', 'admin.collection'])
  expect(by.get('admin.database')).toEqual(['admin.database.destructive'])
  expect(by.get('collect.view')).toEqual(['collect.manage', 'admin.collection'])
  expect(by.has('archive.view')).toBe(false)
})

test('a role id from its name, always a valid one', () => {
  expect(roleIdOf('Solo lectura')).toBe('solo-lectura')
  expect(roleIdOf('  Analista de datos (TikTok) ')).toBe('analista-de-datos-tiktok')
  expect(roleIdOf('Moderación')).toBe('moderacion')
  for (const name of ['Editor', 'Equipo de redes', 'Ñandú 2']) expect(ROLE_ID.test(roleIdOf(name))).toBe(true)
})
