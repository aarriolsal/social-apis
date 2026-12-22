import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router'
import type { TikTokProfile, TikTokUserVideos, TikTokVideo } from '@social-apis/tiktok/api-types'
import { Avatar, VerifiedBadge } from '../../components/Avatar'
import { FollowButton } from '../../components/FollowButton'
import { Icon } from '../../components/Icons'
import { JsonLinks } from '../../components/JsonLinks'
import { RichText } from '../../components/RichText'
import { Async } from '../../components/States'
import { ApiError, apiGet, useApi } from '../../lib/api'
import { tiktokApi } from './api'
import { formatCount, formatFullCount } from '../../lib/format'
import { useRecordVisit, type LibraryItem } from '../../lib/library'
import { NotFound } from '../../components/NotFound'
import { AccountGate, CaptchaNotice } from './AccountNeeded'
import { NETWORK, needsAccount, TIKTOK_LINKS } from './shared'
import { VideoGrid } from './VideoGrid'

// The API serves up to page 20 (about 500 videos).
const MAX_PAGE = 20

const libraryItem = (profile: TikTokProfile): Omit<LibraryItem, 'at'> => ({
  kind: 'profile',
  key: profile.username,
  label: `@${profile.username}`,
  sublabel: profile.name || undefined,
  image: profile.avatar_url,
  path: `/tiktok/@${profile.username}`,
})

const Count = ({ value, label }: { value: number | null; label: string }) =>
  value == null ? null : (
    <span>
      <strong title={formatFullCount(value)}>{formatCount(value)}</strong> {label}
    </span>
  )

const ProfileHeader = ({ profile }: { profile: TikTokProfile }) => (
  <section className="profile-header">
    <div className="profile-top">
      <div>
        <h1>{profile.name}</h1>
        <p className="profile-handle">
          @{profile.username}
          {profile.is_verified && <VerifiedBadge />}
          {profile.is_private && <span className="muted"> · 🔒 Cuenta privada</span>}
        </p>
      </div>
      <Avatar src={profile.avatar_url} name={profile.username} size={84} />
    </div>
    {profile.live_room_id && (
      <a href={`${profile.url}/live`} target="_blank" rel="noreferrer noopener" className="live-badge">
        ● En directo ahora
      </a>
    )}
    {profile.bio && <RichText text={profile.bio} links={TIKTOK_LINKS} />}
    <p className="profile-stats">
      {profile.category && <span>{profile.category}</span>}
      {profile.website && (
        <a href={profile.website} target="_blank" rel="noreferrer noopener" className="profile-link">
          <Icon name="link" size={14} /> {profile.website.replace(/^https?:\/\//, '')}
        </a>
      )}
    </p>
    <p className="profile-stats">
      <Count value={profile.followers} label="seguidores" />
      <Count value={profile.following} label="siguiendo" />
      <Count value={profile.likes} label="me gusta" />
      <Count value={profile.videos} label="vídeos" />
    </p>
    <div className="profile-actions">
      <FollowButton network={NETWORK} item={libraryItem(profile)} />
      <a href={profile.url} target="_blank" rel="noreferrer noopener" className="text-button">
        <Icon name="external" size={14} /> Ver en TikTok
      </a>
    </div>
  </section>
)

// The profile's videos, a page at a time: the next one loads when scrolling reaches the end
// of the grid (or with the button). The server reads them in a headless Chrome and spaces
// its requests out, so each page takes a few seconds.
const ProfileVideos = ({ username }: { username: string }) => {
  const [attempt, setAttempt] = useState(0)
  const retry = useCallback(() => setAttempt((value) => value + 1), [])
  const first = useApi<TikTokUserVideos>(tiktokApi.userVideos(username), attempt)
  const [more, setMore] = useState<TikTokVideo[]>([])
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState<boolean | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const sentinel = useRef<HTMLDivElement>(null)

  const canLoad = first.status === 'success' && (hasMore ?? first.data.has_more) && page < MAX_PAGE && !loading && !error

  const loadMore = useCallback(async () => {
    setLoading(true)
    try {
      const next = await apiGet<TikTokUserVideos>(tiktokApi.userVideos(username, page + 1))
      setMore((current) => [...current, ...next.videos])
      setPage(next.page)
      setHasMore(next.has_more && next.videos.length > 0)
    } catch (caught) {
      setError(caught instanceof ApiError ? caught : new ApiError(String(caught), 0))
    } finally {
      setLoading(false)
    }
  }, [username, page])

  // Only when the user scrolls down to the end: a page that already fits on screen does not
  // chain requests (TikTok answers bursts with captchas).
  useEffect(() => {
    const target = sentinel.current
    if (!target || !canLoad) return
    let scrolled = false
    const onScroll = () => {
      scrolled = true
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    const observer = new IntersectionObserver(
      (entries) => {
        if (scrolled && entries.some((entry) => entry.isIntersecting)) void loadMore()
      },
      { rootMargin: '300px' },
    )
    observer.observe(target)
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', onScroll)
    }
  }, [canLoad, loadMore])

  if (needsAccount(first)) return <AccountGate state={first} what="ver los vídeos de un perfil" onRetry={retry} />

  return (
    <Async state={first} rows={3}>
      {(data) => {
        const seen = new Set<string>()
        const videos = [...data.videos, ...more].filter((video) => !seen.has(video.id) && seen.add(video.id))
        const moreLeft = hasMore ?? data.has_more
        return (
          <>
            <VideoGrid videos={videos} empty="Este perfil no tiene vídeos públicos." />
            <div className="load-more" ref={sentinel}>
              {error ? (
                error.code === 'captcha' ? (
                  // After the wait, clearing the error loads the next page again.
                  <CaptchaNotice retryAfter={error.retryAfter} onRetry={() => setError(null)} />
                ) : (
                  <>
                    <p className="error-text">No se pudieron cargar más: {error.message}</p>
                    <button type="button" className="primary-button" onClick={() => setError(null)}>
                      Reintentar
                    </button>
                  </>
                )
              ) : moreLeft && page < MAX_PAGE ? (
                <button type="button" className="primary-button" onClick={loadMore} disabled={loading}>
                  {loading ? 'Cargando más vídeos…' : 'Cargar más'}
                </button>
              ) : (
                moreLeft && <p className="muted">Para ver más, abre el perfil en TikTok.</p>
              )}
              {videos.length > 0 && <small className="muted">{videos.length} vídeos</small>}
            </div>
          </>
        )
      }}
    </Async>
  )
}

export const TikTokProfilePage = () => {
  const { handle = '' } = useParams()
  const username = handle.startsWith('@') ? handle.slice(1) : null
  const profile = useApi<TikTokProfile>(username ? tiktokApi.user(username) : null)
  useRecordVisit(NETWORK, profile.status === 'success' ? libraryItem(profile.data) : null)

  if (!username) return <NotFound />

  return (
    <>
      <Async
        state={profile}
        rows={2}
        notFound={
          <div className="error-state" role="status">
            <strong>No encontrado</strong>
            <span>TikTok no tiene una cuenta pública @{username}: puede que no exista o esté bloqueada.</span>
          </div>
        }
      >
        {(data) => (
          <>
            <ProfileHeader profile={data} />
            <h2 className="subsection-title">Vídeos</h2>
            {data.is_private ? (
              <p className="empty">Los vídeos de esta cuenta son privados.</p>
            ) : (
              <ProfileVideos key={data.username} username={data.username} />
            )}
          </>
        )}
      </Async>
      <JsonLinks paths={[tiktokApi.user(username), tiktokApi.userVideos(username)]} />
    </>
  )
}
