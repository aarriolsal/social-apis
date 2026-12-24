import { useParams } from 'react-router'
import type { TikTokProfile, TikTokUserVideos } from '@social-apis/tiktok/api-types'
import { Avatar, VerifiedBadge } from '../../components/Avatar'
import { FollowButton } from '../../components/FollowButton'
import { Icon } from '../../components/Icons'
import { JsonLinks } from '../../components/JsonLinks'
import { RichText } from '../../components/RichText'
import { Async } from '../../components/States'
import { useApi } from '../../lib/api'
import { useMorePages } from '../../lib/morePages'
import { tiktokApi } from './api'
import { formatCount, formatFullCount } from '../../lib/format'
import { useRecordVisit, type LibraryItem } from '../../lib/library'
import { NotFound } from '../../components/NotFound'
import { NETWORK, TIKTOK_LINKS } from './shared'
import { VideoGrid } from './VideoGrid'
import { LoadMore } from '../../components/LoadMore'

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
// of the grid.
const ProfileVideos = ({ username }: { username: string }) => {
  const first = useApi<TikTokUserVideos>(tiktokApi.userVideos(username))
  const more = useMorePages(
    first.status === 'success' ? first.data : null,
    (cursor) => tiktokApi.userVideos(username, cursor),
    (page) => page.videos,
  )

  return (
    <Async state={first} rows={3}>
      {(data) => {
        const seen = new Set<string>()
        const videos = [...data.videos, ...more.items].filter((video) => !seen.has(video.id) && seen.add(video.id))
        return (
          <>
            <VideoGrid videos={videos} empty="Este perfil no tiene vídeos públicos." />
            <LoadMore
              hasMore={more.hasMore}
              loading={more.loading}
              error={more.error}
              onLoad={() => void more.loadMore()}
              onlyAfterScroll
              label="Cargando más vídeos…"
            />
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
