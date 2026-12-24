import { useParams } from 'react-router'
import type { TikTokProfile } from '@social-apis/tiktok/api-types'
import { Avatar, VerifiedBadge } from '../../components/Avatar'
import { FollowButton } from '../../components/FollowButton'
import { Icon } from '../../components/Icons'
import { JsonLinks } from '../../components/JsonLinks'
import { RichText } from '../../components/RichText'
import { Async } from '../../components/States'
import { useApi } from '../../lib/api'
import { tiktokApi } from './api'
import { formatCount, formatFullCount } from '../../lib/format'
import { useRecordVisit, type LibraryItem } from '../../lib/library'
import { NotFound } from '../../components/NotFound'
import { NETWORK, TIKTOK_LINKS } from './shared'
import { PagedVideos } from './PagedVideos'
import { PlaylistGrid } from './Playlist'
import { Tabs } from '../../components/Tabs'
import { useTab, type Tab } from '../../lib/useTab'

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

type ProfileTab = 'videos' | 'stories' | 'reposts' | 'playlists'

const TABS: Tab<ProfileTab>[] = [
  { id: 'videos', label: 'Vídeos' },
  { id: 'stories', label: 'Historias' },
  { id: 'reposts', label: 'Reposts' },
  { id: 'playlists', label: 'Listas' },
]

// «Historias» only when the profile has some now (TikTok says so in the profile).
const tabsOf = (profile: TikTokProfile | null) => TABS.filter((tab) => tab.id !== 'stories' || profile?.has_stories)

// Each tab's endpoint, for its JSON links.
const tabPath = (tab: ProfileTab, username: string) =>
  tab === 'reposts'
    ? tiktokApi.userReposts(username)
    : tab === 'playlists'
      ? tiktokApi.userPlaylists(username)
      : tiktokApi.userVideos(username)

const ProfileContent = ({ tab, username }: { tab: ProfileTab; username: string }) => {
  if (tab === 'playlists') return <PlaylistGrid username={username} />
  if (tab === 'stories')
    return <PagedVideos pathFor={(cursor) => tiktokApi.userStories(username, cursor)} empty="Ya no tiene historias: duran 24 horas." />
  if (tab === 'reposts')
    return (
      <PagedVideos pathFor={(cursor) => tiktokApi.userReposts(username, cursor)} empty="Este perfil no ha reposteado nada." showAuthor />
    )
  return <PagedVideos pathFor={(cursor) => tiktokApi.userVideos(username, cursor)} empty="Este perfil no tiene vídeos públicos." />
}

export const TikTokProfilePage = () => {
  const { handle = '' } = useParams()
  const username = handle.startsWith('@') ? handle.slice(1) : null
  const profile = useApi<TikTokProfile>(username ? tiktokApi.user(username) : null)
  const tabs = tabsOf(profile.status === 'success' ? profile.data : null)
  const [tab, setTab] = useTab(tabs)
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
            {data.is_private ? (
              <p className="empty">Los vídeos de esta cuenta son privados.</p>
            ) : (
              <>
                <Tabs tabs={tabs} current={tab} onSelect={setTab} />
                <ProfileContent key={`${data.username}:${tab}`} tab={tab} username={data.username} />
              </>
            )}
          </>
        )}
      </Async>
      <JsonLinks paths={[tiktokApi.user(username), tabPath(tab, username)]} />
    </>
  )
}
