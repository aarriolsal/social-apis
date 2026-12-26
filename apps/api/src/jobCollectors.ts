// What can be collected: each network's collectors, and the items it refreshes, as the
// collection page offers them.

import type { CollectParam, NetworkApi } from '@social-apis/core/server'

// Items a network refreshes (followed or collected by hand): what to ask for them.
export const ITEM_KINDS: Record<string, { label: string; param: CollectParam; prefix: string }> = {
  profile: { label: 'Perfil', param: { name: 'key', label: 'Usuario', placeholder: '@usuario' }, prefix: '@' },
  tag: { label: 'Hashtag o tema', param: { name: 'key', label: 'Hashtag', placeholder: '#tema' }, prefix: '#' },
  place: { label: 'Lugar', param: { name: 'key', label: 'ID del lugar', placeholder: '212988663' }, prefix: '' },
  community: { label: 'Comunidad', param: { name: 'key', label: 'ID de la comunidad', placeholder: '1493446837214187523' }, prefix: '' },
}

export type CollectorInfo = {
  network: string
  kind: string
  group: 'trend' | 'search' | 'item'
  label: string
  params: CollectParam[]
  account?: boolean
}

export const collectorsOf = (apis: NetworkApi[]): CollectorInfo[] =>
  apis.flatMap((api) => [
    ...Object.entries(api.collect).map(([kind, collector]) => ({
      network: api.id,
      kind,
      group: collector.group,
      label: collector.label,
      params: collector.params,
      account: collector.account ?? false,
    })),
    ...Object.keys(api.refresh)
      .filter((kind) => ITEM_KINDS[kind])
      .map((kind) => ({ network: api.id, kind, group: 'item' as const, label: ITEM_KINDS[kind].label, params: [ITEM_KINDS[kind].param] })),
  ])
