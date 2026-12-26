import { expect, test } from 'bun:test'
import type { NetworkApi } from '@social-apis/core/server'
import {
  collectorsOf,
  collectorValues,
  INTERVAL_ERROR,
  ITEM_KINDS,
  readInterval,
  scheduleName,
  type CollectorInfo,
} from '../src/jobCollectors'

test('each network’s collectors, and the items it refreshes that the page knows how to ask for', () => {
  const api = {
    id: 'x',
    collect: {
      trends: { group: 'trend', label: 'Tendencias', params: [] },
      search: { group: 'search', label: 'Búsqueda', params: [], account: true },
    },
    refresh: { profile: {}, tag: {}, unknown: {} },
  } as unknown as NetworkApi
  expect(collectorsOf([api])).toEqual([
    { network: 'x', kind: 'trends', group: 'trend', label: 'Tendencias', params: [], account: false },
    { network: 'x', kind: 'search', group: 'search', label: 'Búsqueda', params: [], account: true },
    { network: 'x', kind: 'profile', group: 'item', label: ITEM_KINDS.profile.label, params: [ITEM_KINDS.profile.param] },
    { network: 'x', kind: 'tag', group: 'item', label: ITEM_KINDS.tag.label, params: [ITEM_KINDS.tag.param] },
  ])
})

test('an interval: whole minutes, from half an hour to a week', () => {
  expect(readInterval(60)).toBe(60)
  expect(readInterval('30')).toBe(30)
  expect([readInterval(29), readInterval(7 * 24 * 60 + 1), readInterval(60.5), readInterval('mucho')]).toEqual([null, null, null, null])
  expect(INTERVAL_ERROR).toContain('30-10080')
})

const trends: CollectorInfo = {
  network: 'x',
  kind: 'trends',
  group: 'trend',
  label: 'Tendencias',
  params: [{ name: 'place', label: 'Sitio', options: [{ value: 'es', label: 'España' }], default: 'es' }],
  account: false,
} as unknown as CollectorInfo
const profile: CollectorInfo = { network: 'x', kind: 'profile', group: 'item', label: 'Perfil', params: [ITEM_KINDS.profile.param] }

test('a collector’s values: given, or its default; an option it doesn’t have, or an empty text, refused', () => {
  expect(collectorValues(trends, {})).toEqual({ place: 'es' })
  expect(collectorValues(trends, { place: 'fr' })).toBe('Invalid place')
  expect(collectorValues(profile, { key: '  @nasa ' })).toEqual({ key: '@nasa' })
  expect(collectorValues(profile, { key: '' })).toBe(`Invalid ${ITEM_KINDS.profile.param.name}`)
  expect(collectorValues(profile, 'nada')).toBe(`Invalid ${ITEM_KINDS.profile.param.name}`)
})

test('a collection’s key and name: an item by its name, the rest by their values', () => {
  const api = {
    collect: { trends: { title: (values: Record<string, string>) => `Tendencias de ${values.place}` } },
  } as unknown as NetworkApi
  expect(scheduleName(trends, api, { place: 'es' })).toEqual({ key: 'place=es', name: 'Tendencias de es' })
  const values = { key: '@nasa' }
  expect(scheduleName(profile, api, values)).toEqual({ key: 'nasa', name: `${ITEM_KINDS.profile.prefix}nasa` })
  expect(values.key).toBe('nasa')
  expect(scheduleName(profile, api, { key: 'no vale' })).toBeNull()
})
