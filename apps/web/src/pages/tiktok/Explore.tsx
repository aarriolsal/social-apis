import { useState } from 'react'
import { useSearchParams } from 'react-router'
import type { TikTokCategories, TikTokExplore, TikTokVideo } from '@social-apis/tiktok/api-types'
import { JsonLinks } from '../../components/JsonLinks'
import { Async } from '../../components/States'
import { apiGet, tiktokApi, useApi } from '../../lib/api'
import { VideoGrid } from './VideoGrid'

const ALL = 120

// Videos of a category; "Más vídeos" asks again (TikTok brings others each time).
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
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Async state={first} rows={2}>
      {(data) => {
        const seen = new Set<string>()
        const videos = [...data.videos, ...more].filter((video) => !seen.has(video.id) && seen.add(video.id))
        if (limit) return <VideoGrid videos={videos.slice(0, limit)} showAuthor />
        return (
          <>
            <VideoGrid videos={videos} showAuthor empty="TikTok no ha devuelto vídeos para esta categoría." />
            <div className="load-more">
              <button type="button" className="primary-button" onClick={loadMore} disabled={loading}>
                {loading ? 'Cargando…' : 'Más vídeos'}
              </button>
              {error && <p className="error-text">No se pudieron cargar más: {error}</p>}
              <small className="muted">{videos.length} vídeos</small>
            </div>
          </>
        )
      }}
    </Async>
  )
}

export const TikTokExplorePage = () => {
  const [params, setParams] = useSearchParams()
  const categories = useApi<TikTokCategories>(tiktokApi.categories())
  const category = Number(params.get('category')) || ALL

  const select = (id: number) =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        if (id === ALL) next.delete('category')
        else next.set('category', String(id))
        return next
      },
      { replace: true },
    )

  return (
    <>
      <header className="page-header">
        <p className="muted">TikTok</p>
        <h1>Explorar</h1>
        <p className="muted">Vídeos populares por categoría, como los ve alguien sin sesión.</p>
      </header>
      <Async state={categories} rows={1}>
        {(data) => (
          <ul className="chips" aria-label="Categorías">
            {data.categories.map((item) => (
              <li key={item.id}>
                <button type="button" className={`chip${item.id === category ? ' active' : ''}`} aria-pressed={item.id === category} onClick={() => select(item.id)}>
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
