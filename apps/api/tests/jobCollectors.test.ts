import { expect, test } from 'bun:test'
import type { NetworkApi } from '@social-apis/core/server'
import { collectorsOf, ITEM_KINDS } from '../src/jobCollectors'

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
