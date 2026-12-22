import { useState } from 'react'
import type { TikTokExplore } from '@social-apis/tiktok/api-types'
import type { XTrending } from '@social-apis/x/api-types'
import { JsonLinks } from '../components/JsonLinks'
import { FeedTimeline } from '../components/library/ForYou'
import { NetworkMark } from '../components/NetworkMark'
import { Loading } from '../components/States'
import { tiktokApi, useApi, xApi, type ApiState } from '../lib/api'
import type { FeedEntry } from '../lib/feed'
import { networkById } from '../networks'
import { LiveRooms } from './tiktok/Live'
import { tiktokEntry } from './tiktok/feed'
import { xEntry } from './x/feed'

type Source = { network: string; path: string; state: ApiState<FeedEntry[]> }

const mapState = <T,>(state: ApiState<T>, map: (data: T) => FeedEntry[]): ApiState<FeedEntry[]> =>
  state.status === 'success' ? { ...state, data: map(state.data) } : state

// One from each network in turn, so neither buries the other (trends have no common order).
const interleave = (lists: FeedEntry[][]) => {
  const out: FeedEntry[] = []
  for (let index = 0; lists.some((list) => index < list.length); index++)
    for (const list of lists) if (index < list.length) out.push(list[index])
  return out
}

// «Tendencias» of the home page: what's trending today in every network that has trends
// (X's top posts and TikTok's Explore), mixed in one timeline.
export const HomeTrends = () => {
  const x = useApi<XTrending>(xApi.trending())
  const tiktok = useApi<TikTokExplore>(tiktokApi.explore())
  const sources: Source[] = [
    { network: 'x', path: xApi.trending(), state: mapState(x, (data) => data.posts.map((post) => xEntry(post))) },
    { network: 'tiktok', path: tiktokApi.explore(), state: mapState(tiktok, (data) => data.videos.map((video) => tiktokEntry(video))) },
  ]
  const [only, setOnly] = useState<string | null>(null)
  const shown = sources.filter((source) => !only || source.network === only)
  const entries = interleave(shown.map((source) => (source.state.status === 'success' ? source.state.data : [])))
  const loading = shown.filter((source) => source.state.status === 'loading' || source.state.status === 'idle')
  const failed = shown.filter((source) => source.state.status === 'error')

  return (
    <section className="for-you">
      <div className="tab-toolbar">
        <div className="chips" role="tablist" aria-label="Redes">
          {[null, ...sources.map((source) => source.network)].map((id) => {
            const network = id ? networkById(id) : null
            return (
              <button
                key={id ?? 'all'}
                type="button"
                role="tab"
                aria-selected={only === id}
                className={only === id ? 'chip active' : 'chip'}
                onClick={() => setOnly(id)}
              >
                {network && <NetworkMark network={network} size={16} />}
                {network ? network.name : 'Todas'}
              </button>
            )
          })}
        </div>
        <span className="muted">Threads e Instagram no tienen tendencias</span>
      </div>

      {entries.length > 0 && <FeedTimeline entries={entries} />}
      {loading.length > 0 &&
        (entries.length ? (
          <p className="muted load-more">Cargando las de {loading.map((source) => networkById(source.network)?.name).join(' y ')}…</p>
        ) : (
          <Loading rows={3} />
        ))}
      {failed.map((source) => (
        <p key={source.network} className="muted feed-failed">
          No se pudieron cargar las tendencias de {networkById(source.network)?.name}
          {source.state.status === 'error' ? `: ${source.state.error.message}` : ''}.
        </p>
      ))}
      {!loading.length && !entries.length && !failed.length && <p className="hint">Ahora mismo no hay tendencias.</p>}
      <JsonLinks paths={shown.map((source) => source.path)} />
    </section>
  )
}

// «Directos» of the home page: TikTok is the only network whose lives can be seen without an account.
export const HomeLive = () => (
  <>
    <div className="tab-toolbar">
      <span className="muted">
        Directos en emisión de TikTok, la única red que los enseña sin cuenta (X, Threads e Instagram no). Se abren en TikTok.
      </span>
    </div>
    <LiveRooms />
    <JsonLinks paths={[tiktokApi.live()]} />
  </>
)
