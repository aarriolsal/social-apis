import { useCallback, useState } from 'react'
import { useParams } from 'react-router'
import type { ContentSearch } from '@social-apis/db/api-types'
import type { TikTokProfile, TikTokUserStories } from '@social-apis/tiktok/api-types'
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
import { archiveApi } from '../../lib/archive'
import { allStories, inOrder, keptStory, liveStory, type Story } from './stories'
import { StoryGrid, StoryViewer } from './Stories'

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

// `onStories`: it has stories today; the picture opens them (with TikTok's ring around it).
const ProfileHeader = ({ profile, onStories }: { profile: TikTokProfile; onStories?: () => void }) => (
  <section className="profile-header tiktok-profile-header">
    <div className="tiktok-profile-main">
      <div className="profile-top">
        <div>
          <h1>{profile.name}</h1>
          <p className="profile-handle">
            @{profile.username}
            {profile.is_verified && <VerifiedBadge />}
            {profile.is_private && <span className="muted"> · 🔒 Cuenta privada</span>}
          </p>
        </div>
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
    </div>
    {onStories ? (
      <button type="button" className="story-ring" onClick={onStories} aria-label={`Ver las historias de hoy de @${profile.username}`}>
        <Avatar src={profile.avatar_url} name={profile.username} size={112} />
      </button>
    ) : (
      <Avatar src={profile.avatar_url} name={profile.username} size={112} />
    )}
  </section>
)

type ProfileTab = 'videos' | 'stories' | 'reposts' | 'playlists'

const TABS: Tab<ProfileTab>[] = [
  { id: 'videos', label: 'Vídeos' },
  { id: 'stories', label: 'Historias' },
  { id: 'reposts', label: 'Reposts' },
  { id: 'playlists', label: 'Listas' },
]

// «Historias» only when there are some: today's or kept in the archive.
const tabsOf = (hasStories: boolean) => TABS.filter((tab) => tab.id !== 'stories' || hasStories)

// Each tab's endpoint, for its JSON links.
const tabPath = (tab: ProfileTab, username: string) =>
  tab === 'stories'
    ? archiveApi.stories('tiktok', username)
    : tab === 'reposts'
      ? tiktokApi.userReposts(username)
      : tab === 'playlists'
        ? tiktokApi.userPlaylists(username)
        : tiktokApi.userVideos(username)

const ProfileContent = ({ tab, username, stories }: { tab: ProfileTab; username: string; stories: StoriesState }) => {
  if (tab === 'playlists') return <PlaylistGrid username={username} />
  if (tab === 'stories')
    return (
      <StoryGrid
        stories={stories.all}
        // The grid goes newest first; the viewer plays them as posted, from the one chosen.
        onOpen={(start) => {
          const played = inOrder(stories.all)
          stories.open(
            played,
            played.findIndex((story) => story.id === stories.all[start].id),
          )
        }}
      />
    )
  if (tab === 'reposts')
    return (
      <PagedVideos pathFor={(cursor) => tiktokApi.userReposts(username, cursor)} empty="Este perfil no ha reposteado nada." showAuthor />
    )
  return <PagedVideos pathFor={(cursor) => tiktokApi.userVideos(username, cursor)} empty="Este perfil no tiene vídeos públicos." />
}

type StoriesState = { today: Story[]; all: Story[]; open: (stories: Story[], start: number) => void }

// Today's stories (TikTok's, which also keeps them) and every one kept of the profile.
const useStories = (username: string | null, profile: TikTokProfile | null) => {
  const live = useApi<TikTokUserStories>(username && profile?.has_stories ? tiktokApi.userStories(username) : null)
  // Without the archive (no database) there are just today's.
  const kept = useApi<ContentSearch>(username ? archiveApi.stories('tiktok', username) : null)
  const today = live.status === 'success' ? live.data.stories.map(liveStory) : []
  const all = allStories(today, kept.status === 'success' ? kept.data.posts.map(keptStory) : [])
  const [viewer, setViewer] = useState<{ stories: Story[]; start: number } | null>(null)
  const open = useCallback((stories: Story[], start: number) => setViewer({ stories, start }), [])
  const close = useCallback(() => setViewer(null), [])
  return {
    state: { today, all, open },
    viewer: viewer && <StoryViewer key={viewer.start} stories={viewer.stories} start={viewer.start} onClose={close} />,
  }
}

export const TikTokProfilePage = () => {
  const { handle = '' } = useParams()
  const username = handle.startsWith('@') ? handle.slice(1) : null
  const profile = useApi<TikTokProfile>(username ? tiktokApi.user(username) : null)
  const stories = useStories(username, profile.status === 'success' ? profile.data : null)
  const tabs = tabsOf(stories.state.all.length > 0)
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
            <ProfileHeader
              profile={data}
              onStories={stories.state.today.length ? () => stories.state.open(inOrder(stories.state.today), 0) : undefined}
            />
            {data.is_private ? (
              <p className="empty">Los vídeos de esta cuenta son privados.</p>
            ) : (
              <>
                <Tabs tabs={tabs} current={tab} onSelect={setTab} />
                <ProfileContent key={`${data.username}:${tab}`} tab={tab} username={data.username} stories={stories.state} />
              </>
            )}
          </>
        )}
      </Async>
      {stories.viewer}
      <JsonLinks paths={[tiktokApi.user(username), tabPath(tab, username)]} />
    </>
  )
}
