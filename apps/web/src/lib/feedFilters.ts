import { periodStart, TREND_PERIODS, type TrendPeriod } from './periods'
import { isVideo } from './media'
import { useUpdateParams } from './useUpdateParams'

// Filters of a list of posts from any network (Siguiendo, Explorar), as «Tendencias» has, in
// the URL: ?redes=x,tiktok (none: all), ?periodo=day|week|month (none: any date) and
// ?tipo=photo|video|text. They filter what has arrived; the list keeps loading pages.
export type FeedKind = 'photo' | 'video' | 'text'

export const FEED_KINDS: { value: FeedKind; label: string }[] = [
  { value: 'photo', label: 'Con fotos' },
  { value: 'video', label: 'Con vídeo' },
  { value: 'text', label: 'Solo texto' },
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
  const chosen = (params.get('redes') ?? '').split(',').filter((id) => networks.includes(id))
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
  return { filter, count, apply, update }
}
