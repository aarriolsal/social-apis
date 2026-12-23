import { useParams } from 'react-router'
import { useState } from 'react'
import type { ContentSearch, StoredPost } from '@social-apis/db/api-types'
import type { XProfile, XUserHighlights, XUserPosts, XProfileTab } from '@social-apis/x/api-types'
import { FeedPost } from '../../components/library/FeedPost'
import { LoadMore } from '../../components/LoadMore'
import { useConnected } from '../../lib/accounts'
import { apiGet } from '../../lib/api'
import { archiveApi, storedEntry } from '../../lib/archive'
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
import { useFollowing, useRecordVisit, type LibraryItem } from '../../lib/library'
import { useTab, type Tab } from '../../lib/useTab'
import { NotFound } from '../../components/NotFound'
import { PagedPostList } from './PagedPostList'
import { PostCard, PostList } from './PostCard'
import { formatJoined, NETWORK, X_LINKS } from './shared'

type Sort = 'recent' | 'top'
// The tabs only the account can read (as x.com's profile shows them logged in).
type AccountTab = 'replies' | 'reposts' | 'media'
type ProfileTab = Sort | 'highlights' | AccountTab
const TABS: Tab<ProfileTab>[] = [
  { id: 'recent', label: 'Últimos' },
  { id: 'replies', label: 'Respuestas' },
  { id: 'reposts', label: 'Reposts' },
  { id: 'media', label: 'Multimedia' },
  { id: 'top', label: 'Más populares' },
  { id: 'highlights', label: 'Destacados' },
]
const ACCOUNT_TABS: ProfileTab[] = ['replies', 'reposts', 'media']
const EMPTY: Record<'posts' | AccountTab, string> = {
  posts: 'Sin publicaciones visibles.',
  replies: 'No ha respondido a nadie.',
  reposts: 'No ha hecho reposts.',
  media: 'No ha publicado fotos ni vídeos.',
}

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

// Logged out X gives 5 posts. `followed`: the latest ones, then all those kept of the
// profile (its posts are kept every time it's refreshed, so they add up over time).
const ProfilePosts = ({ username, sort, followed }: { username: string; sort: Sort; followed: boolean }) => {
  const posts = useApi<XUserPosts>(xApi.userPosts(username, sort))
  const kept = followed && sort === 'recent'
  return (
    <Async state={posts} rows={3}>
      {(data) => (
        <>
          {data.pinned && sort === 'recent' && <PostCard post={data.pinned} note="📌 Fijado" />}
          <PostList posts={data.posts} empty="Sin publicaciones visibles." />
          {kept ? (
            <KeptPosts username={username} shown={[...(data.pinned ? [data.pinned.id] : []), ...data.posts.map((post) => post.id)]} />
          ) : (
            <p className="hint-inline muted">
              Sin sesión, X solo enseña {sort === 'top' ? 'los 5 posts con más me gusta' : 'los 5 últimos posts originales'} de cada perfil
              (sin respuestas ni reposts).
            </p>
          )}
        </>
      )}
    </Async>
  )
}

// The profile's posts in the archive (newest first), but those `shown` above; 20 at a time.
const KeptPosts = ({ username, shown }: { username: string; shown: string[] }) => {
  const params = new URLSearchParams({ network: NETWORK, author: username })
  const first = useApi<ContentSearch>(archiveApi.search(params))
  const [more, setMore] = useState<StoredPost[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (first.status !== 'success') return null
  const all = [...first.data.posts, ...more]
  const posts = all.filter((post) => !shown.includes(post.id))
  const loadMore = async () => {
    setLoading(true)
    setError(null)
    try {
      const page = await apiGet<ContentSearch>(archiveApi.search(params, all.length))
      setMore((current) => [...current, ...page.posts])
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setLoading(false)
    }
  }
  if (!posts.length) return null
  return (
    <section className="kept-posts">
      <h3 className="kept-posts-title">
        Guardados <span className="muted">{formatCount(first.data.total)}</span>
      </h3>
      <div className="feed-timeline">
        {posts.map((post) => (
          <FeedPost key={post.id} entry={storedEntry(post)} />
        ))}
      </div>
      <LoadMore hasMore={all.length < first.data.total} loading={loading} error={error} onLoad={() => void loadMore()} />
    </section>
  )
}

// With the account: a tab of its profile as x.com shows it logged in (all its posts, its
// replies, reposts or photos and videos), 20 a page.
const TimelinePosts = ({ username, tab }: { username: string; tab: 'posts' | AccountTab }) => {
  const first = useApi<XProfileTab>(xApi.userTimeline(username, tab))
  return (
    <Async state={first} rows={3}>
      {(data) => (
        <>
          {data.pinned && <PostCard post={data.pinned} note="📌 Fijado" />}
          <PagedPostList
            initial={data.posts.filter((post) => post.id !== data.pinned?.id)}
            cursor={data.next_cursor}
            pathFor={(cursor) => xApi.userTimeline(username, tab, cursor)}
            empty={EMPTY[tab]}
          />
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
  const connected = useConnected('x')
  const { isFollowing } = useFollowing(NETWORK)
  // With the account, «Últimos» is the whole profile; without, X's 5 (and what's kept).
  const timeline: 'posts' | AccountTab | null =
    connected === true && (tab === 'recent' || ACCOUNT_TABS.includes(tab)) ? (tab === 'recent' ? 'posts' : (tab as AccountTab)) : null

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
            ) : tab === 'highlights' ? (
              <ProfileHighlights key={data.username} username={data.username} />
            ) : timeline ? (
              <TimelinePosts key={`${data.username}:${timeline}`} username={data.username} tab={timeline} />
            ) : connected === null ? null : ACCOUNT_TABS.includes(tab) ? (
              <p className="empty">X solo enseña esta pestaña con sesión: conecta tu cuenta de X en «Cuentas».</p>
            ) : (
              <ProfilePosts
                key={`${data.username}:${tab}`}
                username={data.username}
                sort={tab as Sort}
                followed={isFollowing({ kind: 'profile', key: data.username })}
              />
            )}
          </>
        )}
      </Async>
      <JsonLinks
        paths={[
          xApi.user(username),
          tab === 'highlights'
            ? xApi.userHighlights(username)
            : timeline
              ? xApi.userTimeline(username, timeline)
              : xApi.userPosts(username, tab === 'top' ? 'top' : 'recent'),
        ]}
      />
    </>
  )
}
