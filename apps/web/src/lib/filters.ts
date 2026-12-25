import { periodStart, TREND_PERIODS, type TrendPeriod } from './periods'
import { isVideo } from './media'
import { useUpdateParams } from './useUpdateParams'
import { t } from './i18n'

// The filters of the lists of posts, in the URL.

// Which networks (every filter dialog: «Tendencias», «Siguiendo», «Explorar»): ?redes=x,tiktok.
// None marked, nothing in the URL: all of them.
const NETWORKS_PARAM = 'redes'

// A filter with several values: ?<key>=a&<key>=b (none: removed).
export const setParamValues = (params: URLSearchParams, key: string, values: string[]) => {
  params.delete(key)
  for (const value of values) params.append(key, value)
}

export const NETWORKS_NOTE = t('feedFilters.networksNote')

// The networks chosen, of those the list can have (`ids`; others in the URL are ignored).
export const chosenNetworks = (params: URLSearchParams, ids: string[]) =>
  (params.get(NETWORKS_PARAM) ?? '').split(',').filter((id) => ids.includes(id))

export const setChosenNetworks = (params: URLSearchParams, ids: string[]) => {
  if (ids.length) params.set(NETWORKS_PARAM, ids.join(','))
  else params.delete(NETWORKS_PARAM)
}

// A list of posts from any network (Siguiendo, Explorar): besides the networks,
// ?periodo=day|week|month (none: any date) and ?tipo=photo|video|text. They filter what has
// arrived; the list keeps loading pages.
export type FeedKind = 'photo' | 'video' | 'text'

export const FEED_KINDS: { value: FeedKind; label: string }[] = [
  { value: 'photo', label: t('feedFilters.photo') },
  { value: 'video', label: t('feedFilters.video') },
  { value: 'text', label: t('feedFilters.text') },
]

export type FeedFilter = { networks: string[]; period: TrendPeriod | null; kind: FeedKind | null }

type Filterable = { network: string; created_at: string | null; media: { type: string }[] }

const kindOf = (entry: Filterable, kind: FeedKind) => {
  if (kind === 'text') return entry.media.length === 0
  if (kind === 'video') return entry.media.some(isVideo)
  return entry.media.some((item) => !isVideo(item))
}

// `networks`: those the list can have (others in the URL are ignored).
export const useFeedFilter = (networks: string[]) => {
  const [params, update] = useUpdateParams()
  const chosen = chosenNetworks(params, networks)
  const period = TREND_PERIODS.find((item) => item.id === params.get('periodo'))?.id ?? null
  const kind = FEED_KINDS.find((item) => item.value === params.get('tipo'))?.value ?? null
  const filter: FeedFilter = { networks: chosen, period, kind }
  const count = chosen.length + (period ? 1 : 0) + (kind ? 1 : 0)
  const apply = <T extends Filterable>(entries: T[]) => {
    if (!count) return entries
    const since = period ? periodStart(period) : null
    return entries.filter(
      (entry) =>
        (!chosen.length || chosen.includes(entry.network)) &&
        (!since || (entry.created_at !== null && entry.created_at.slice(0, 10) >= since)) &&
        (!kind || kindOf(entry, kind)),
    )
  }
  const setNetworks = (ids: string[]) => update((next) => setChosenNetworks(next, ids))
  const setPeriod = (value: string | null) => update({ periodo: value })
  const setKind = (value: string | null) => update({ tipo: value })
  const clear = () =>
    update((next) => {
      setChosenNetworks(next, [])
      next.delete('periodo')
      next.delete('tipo')
    })
  return { filter, count, apply, setNetworks, setPeriod, setKind, clear }
}
