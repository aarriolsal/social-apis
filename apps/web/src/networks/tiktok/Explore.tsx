import { useState } from 'react'
import { useUpdateParams } from '../../lib/useUpdateParams'
import type { TikTokCategories, TikTokExplore, TikTokVideo } from '@social-apis/tiktok/api-types'
import { JsonLinks } from '../../components/JsonLinks'
import { Async } from '../../components/States'
import { apiGet, useApi } from '../../lib/api'
import { tiktokApi } from './api'
import { EntryGrid } from '../../components/library/EntryGrid'
import { tiktokEntry } from './feed'
import { LoadMore } from '../../components/LoadMore'
import { t } from '../../lib/i18n'
import { errorMessage } from '../../lib/errors'

const ALL = 120
// Each batch is another request to TikTok: enough for a long scroll, not endless.
const MAX_BATCHES = 20

// Videos of a category; scrolling to the end asks again (TikTok brings others each time),
// up to MAX_BATCHES.
export const ExploreVideos = ({ category, limit }: { category: number; limit?: number }) => {
  const first = useApi<TikTokExplore>(tiktokApi.explore(category))
  const [more, setMore] = useState<TikTokVideo[]>([])
  const [batch, setBatch] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadMore = async () => {
    setLoading(true)
    setError(null)
    try {
      const next = await apiGet<TikTokExplore>(tiktokApi.explore(category, batch + 1))
      setBatch(batch + 1)
      setMore((current) => [...current, ...next.videos])
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Async state={first} rows={2}>
      {(data) => {
        const seen = new Set<string>()
        const videos = [...data.videos, ...more]
          .filter((video) => !seen.has(video.id) && seen.add(video.id))
          .map((video) => tiktokEntry(video))
        if (limit) return <EntryGrid entries={videos.slice(0, limit)} showAuthor />
        return (
          <>
            <EntryGrid entries={videos} showAuthor empty={t('tiktok.noCategoryVideos')} />
            <LoadMore hasMore={batch < MAX_BATCHES} loading={loading} error={error} onLoad={() => void loadMore()} onlyAfterScroll />
          </>
        )
      }}
    </Async>
  )
}

export const TikTokExplorePage = () => {
  const [params, update] = useUpdateParams()
  const categories = useApi<TikTokCategories>(tiktokApi.categories())
  const category = Number(params.get('category')) || ALL

  const select = (id: number) => update({ category: id === ALL ? null : String(id) })

  return (
    <>
      <Async state={categories} rows={1}>
        {(data) => (
          <ul className="chips tab-toolbar" aria-label={t('tiktok.categories')}>
            {data.categories.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={`chip${item.id === category ? ' active' : ''}`}
                  aria-pressed={item.id === category}
                  onClick={() => select(item.id)}
                >
                  {item.name}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Async>
      <ExploreVideos key={category} category={category} />
      <JsonLinks paths={[tiktokApi.categories(), tiktokApi.explore(category)]} />
    </>
  )
}
