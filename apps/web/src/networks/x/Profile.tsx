import { useParams } from 'react-router'
import type { XProfile, XUserHighlights, XUserPosts } from '@social-apis/x/api-types'
import { Avatar, VerifiedBadge } from '../../components/Avatar'
import { FollowButton } from '../../components/FollowButton'
import { Icon } from '../../components/Icons'
import { JsonLinks } from '../../components/JsonLinks'
import { RichText } from '../../components/RichText'
import { Async } from '../../components/States'
import { Tabs } from '../../components/Tabs'
import { useApi } from '../../lib/api'
import { xApi } from './api'
import { formatCount, formatFullCount } from '../../lib/format'
import { useRecordVisit, type LibraryItem } from '../../lib/library'
import { useTab, type Tab } from '../../lib/useTab'
import { NotFound } from '../../components/NotFound'
import { PagedPostList } from './PagedPostList'
import { PostCard, PostList } from './PostCard'
import { formatJoined, NETWORK, X_LINKS } from './shared'

type Sort = 'recent' | 'top'
type ProfileTab = Sort | 'highlights'
const TABS: Tab<ProfileTab>[] = [
  { id: 'recent', label: 'Últimos' },
  { id: 'top', label: 'Más populares' },
  { id: 'highlights', label: 'Destacados' },
]

const libraryItem = (profile: XProfile): Omit<LibraryItem, 'at'> => ({
  kind: 'profile',
  key: profile.username,
  label: `@${profile.username}`,
  sublabel: profile.name || undefined,
  image: profile.avatar_url,
  path: `/x/@${profile.username}`,
})

const Count = ({ value, label }: { value: number | null; label: string }) =>
  value == null ? null : (
    <span>
      <strong title={formatFullCount(value)}>{formatCount(value)}</strong> {label}
    </span>
  )

const VERIFIED_TYPE: Record<string, string> = { Business: 'Organización verificada', Government: 'Cuenta gubernamental' }

const ProfileHeader = ({ profile }: { profile: XProfile }) => (
  <section className="profile-header">
    {profile.banner_url && <img className="x-banner" src={profile.banner_url} alt="" referrerPolicy="no-referrer" />}
    <div className="profile-top">
      <div>
        <h1>{profile.name}</h1>
        <p className="profile-handle">
          @{profile.username}
          {profile.is_verified && <VerifiedBadge />}
          {profile.verified_type && <span className="muted"> · {VERIFIED_TYPE[profile.verified_type] ?? profile.verified_type}</span>}
          {profile.is_protected && <span className="muted"> · 🔒 Posts protegidos</span>}
        </p>
      </div>
      <Avatar src={profile.avatar_url} name={profile.username} size={84} />
    </div>
    {profile.bio && <RichText text={profile.bio} links={X_LINKS} />}
    <p className="profile-stats">
      {profile.category && <span>{profile.category}</span>}
      {profile.location && <span>📍 {profile.location}</span>}
      {profile.website && (
        <a href={profile.website.url} target="_blank" rel="noreferrer noopener" className="profile-link">
          <Icon name="link" size={14} /> {profile.website.label}
        </a>
      )}
      {profile.created_at && <span className="muted">Se unió en {formatJoined(profile.created_at)}</span>}
    </p>
    <p className="profile-stats">
      <Count value={profile.followers} label="seguidores" />
      <Count value={profile.following} label="siguiendo" />
      <Count value={profile.posts_count} label="posts" />
    </p>
    <div className="profile-actions">
      <FollowButton network={NETWORK} item={libraryItem(profile)} />
      <a href={profile.url} target="_blank" rel="noreferrer noopener" className="text-button">
        <Icon name="external" size={14} /> Ver en X
      </a>
    </div>
  </section>
)

const ProfilePosts = ({ username, sort }: { username: string; sort: Sort }) => {
  const posts = useApi<XUserPosts>(xApi.userPosts(username, sort))
  return (
    <Async state={posts} rows={3}>
      {(data) => (
        <>
          {data.pinned && sort === 'recent' && <PostCard post={data.pinned} note="📌 Fijado" />}
          <PostList posts={data.posts} empty="Sin publicaciones visibles." />
          <p className="hint-inline muted">
            Sin sesión, X solo enseña {sort === 'top' ? 'los 5 posts con más me gusta' : 'los 5 últimos posts originales'} de cada
            perfil (sin respuestas ni reposts).
          </p>
        </>
      )}
    </Async>
  )
}

// The posts the profile chose to highlight, 20 a page.
const ProfileHighlights = ({ username }: { username: string }) => {
  const highlights = useApi<XUserHighlights>(xApi.userHighlights(username))
  return (
    <Async state={highlights} rows={3}>
      {(data) => (
        <PagedPostList
          initial={data.posts}
          cursor={data.next_cursor}
          pathFor={(cursor) => xApi.userHighlights(username, cursor)}
          empty="Este perfil no tiene posts destacados."
        />
      )}
    </Async>
  )
}

export const XProfilePage = () => {
  const { handle = '' } = useParams()
  const username = handle.startsWith('@') ? handle.slice(1) : null
  const profile = useApi<XProfile>(username ? xApi.user(username) : null)
  const [tab, setTab] = useTab(TABS)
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
            <span>X no tiene una cuenta pública @{username}: puede que no exista o esté suspendida.</span>
          </div>
        }
      >
        {(data) => (
          <>
            <ProfileHeader profile={data} />
            <Tabs tabs={TABS} current={tab} onSelect={setTab} />
            {data.is_protected ? (
              <p className="empty">Los posts de esta cuenta están protegidos.</p>
            ) : (
              tab === 'highlights' ? (
                <ProfileHighlights key={data.username} username={data.username} />
              ) : (
                <ProfilePosts key={`${data.username}:${tab}`} username={data.username} sort={tab} />
              )
            )}
          </>
        )}
      </Async>
      <JsonLinks paths={[xApi.user(username), tab === 'highlights' ? xApi.userHighlights(username) : xApi.userPosts(username, tab)]} />
    </>
  )
}
