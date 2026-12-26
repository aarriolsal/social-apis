// What can be collected: each network's collectors, and the items it refreshes, as the
// collection page offers them.

import { isBody, type CollectParam, type NetworkApi } from '@social-apis/core/server'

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

// How often a collection can run: from every half hour to once a week.
const INTERVAL = [30, 7 * 24 * 60] as const

export const INTERVAL_ERROR = `Invalid interval: ${INTERVAL[0]}-${INTERVAL[1]} minutes`

// An interval in minutes within INTERVAL, or null.
export const readInterval = (value: unknown) => {
  const interval = Number(value)
  return Number.isInteger(interval) && interval >= INTERVAL[0] && interval <= INTERVAL[1] ? interval : null
}

// Each of the collector's values, as given or its default; or why one isn't valid.
export const collectorValues = (collector: CollectorInfo, given: unknown): Record<string, string> | string => {
  const raw = isBody(given) ? given : {}
  const values: Record<string, string> = {}
  for (const param of collector.params) {
    const value = raw[param.name]
    const text = typeof value === 'string' ? value.trim() : (param.default ?? '')
    const valid = param.options ? param.options.some((option) => option.value === text) : text.length > 0 && text.length <= 100
    if (!valid) return `Invalid ${param.name}`
    values[param.name] = text
  }
  return values
}

// A collection's key and name. An item's key is its name (without @ or #); the others', their
// values: the same collection twice is the same one. Null if the item's name can't be one.
export const scheduleName = (collector: CollectorInfo, api: NetworkApi, values: Record<string, string>) => {
  if (collector.group !== 'item') {
    return {
      key: collector.params.map((param) => `${param.name}=${values[param.name]}`).join('&'),
      name: api.collect[collector.kind].title(values),
    }
  }
  const key = values.key.replace(/^[@#]/, '')
  if (!/^[\p{L}\p{N}_.-]{1,100}$/u.test(key)) return null
  values.key = key
  return { key, name: `${ITEM_KINDS[collector.kind].prefix}${key}` }
}
