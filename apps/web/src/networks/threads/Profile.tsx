import { useParams } from 'react-router'
import type {
  ThreadsProfile,
  ThreadsUserInterests,
  ThreadsUserLinks,
  ThreadsUserMedia,
  ThreadsUserReplies,
  ThreadsUserReposts,
  ThreadsUserThreads,
} from '@social-apis/threads/api-types'
import { Link } from 'react-router'
import { Avatar, VerifiedBadge } from '../../components/Avatar'
import { Icon } from '../../components/Icons'
import { JsonLinks } from '../../components/JsonLinks'
import { PostCard, PostList } from './PostCard'
import { Async } from '../../components/States'
import { Tabs } from '../../components/Tabs'
import { useTab, type Tab } from '../../lib/useTab'
import { FollowButton } from '../../components/FollowButton'
import { useApi } from '../../lib/api'
import { threadsApi } from './api'
import { useRecordVisit, type LibraryItem } from '../../lib/library'
import { formatCount, formatFullCount } from '../../lib/format'
import { NotFound } from '../../components/NotFound'

type ProfileTab = 'threads' | 'replies' | 'media' | 'reposts'

const TABS: Tab<ProfileTab>[] = [
  { id: 'threads', label: 'Hilos' },
  { id: 'replies', label: 'Respuestas' },
  { id: 'media', label: 'Multimedia' },
  { id: 'reposts', label: 'Reposts' },
]

const libraryItem = (profile: ThreadsProfile): Omit<LibraryItem, 'at'> => ({
  kind: 'profile',
  key: profile.username,
  label: `@${profile.username}`,
  sublabel: profile.full_name || undefined,
  image: profile.profile_pics[0]?.url,
  path: `/threads/@${profile.username}`,
})

const ProfileHeader = ({ profile }: { profile: ThreadsProfile }) => {
  const interests = useApi<ThreadsUserInterests>(threadsApi.userInterests(profile.username))
  const links = useApi<ThreadsUserLinks>(threadsApi.userLinks(profile.username))
  const picture = profile.profile_pics.at(-1)?.url ?? profile.profile_pics[0]?.url

  return (
    <section className="profile-header">
      <div className="profile-top">
        <div>
          <h1>{profile.full_name || profile.username}</h1>
          <p className="profile-handle">
            @{profile.username}
            {profile.is_verified && <VerifiedBadge />}
          </p>
        </div>
        <Avatar src={picture} name={profile.username} size={84} />
      </div>
      {profile.biography && <p className="profile-bio">{profile.biography}</p>}
      <p className="profile-stats">
        <strong title={formatFullCount(profile.follower_count)}>{formatCount(profile.follower_count)}</strong> seguidores
        {links.status === 'success' &&
          links.data.links.map((link) => (
            <a key={link.url} href={link.url} target="_blank" rel="noreferrer noopener" className="profile-link">
              <Icon name="link" size={14} />
              {link.title || link.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}
            </a>
          ))}
      </p>
      <div>
        <FollowButton network="threads" item={libraryItem(profile)} />
      </div>
      {interests.status === 'success' && interests.data.interests.length > 0 && (
        <ul className="chips" aria-label="Intereses">
          {interests.data.interests.map((interest) => (
            <li key={interest.id}>
              <Link to={`/threads/tag/${encodeURIComponent(interest.name)}`} className="chip">
                {interest.display_name}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

const ThreadsTab = ({ username }: { username: string }) => (
  <Async state={useApi<ThreadsUserThreads>(threadsApi.userThreads(username))}>
    {(data) => <PostList posts={data.threads} empty="Este perfil no tiene hilos públicos." />}
  </Async>
)

const RepliesTab = ({ username }: { username: string }) => (
  <Async state={useApi<ThreadsUserReplies>(threadsApi.userReplies(username))}>
    {(data) => <PostList posts={data.replies} empty="No hay respuestas." />}
  </Async>
)

const MediaTab = ({ username }: { username: string }) => (
  <Async state={useApi<ThreadsUserMedia>(threadsApi.userMedia(username))}>
    {(data) => <PostList posts={data.threads} empty="No hay publicaciones con foto o vídeo." />}
  </Async>
)

const RepostsTab = ({ username }: { username: string }) => (
  <Async state={useApi<ThreadsUserReposts>(threadsApi.userReposts(username))}>
    {(data) =>
      data.reposts.length ? (
        <div className="post-list">
          {data.reposts.map((repost) => (
            <PostCard key={repost.post.id} post={repost.post} note="Reposteado" />
          ))}
        </div>
      ) : (
        <p className="empty">No hay reposts.</p>
      )
    }
  </Async>
)

const TAB_VIEWS = { threads: ThreadsTab, replies: RepliesTab, media: MediaTab, reposts: RepostsTab }
const TAB_PATHS = {
  threads: threadsApi.userThreads,
  replies: threadsApi.userReplies,
  media: threadsApi.userMedia,
  reposts: threadsApi.userReposts,
}

export const ThreadsProfilePage = () => {
  const { handle = '' } = useParams()
  const username = handle.startsWith('@') ? handle.slice(1) : null
  const profile = useApi<ThreadsProfile>(username ? threadsApi.user(username) : null)
  const [tab, setTab] = useTab(TABS)
  useRecordVisit('threads', profile.status === 'success' ? libraryItem(profile.data) : null)

  if (!username) return <NotFound />
  const View = TAB_VIEWS[tab]

  return (
    <Async state={profile} rows={1}>
      {(data) => (
        <>
          <ProfileHeader profile={data} />
          <Tabs tabs={TABS} current={tab} onSelect={setTab} />
          <View username={data.username} />
          <JsonLinks
            paths={[
              threadsApi.user(data.username),
              TAB_PATHS[tab](data.username),
              threadsApi.userInterests(data.username),
              threadsApi.userLinks(data.username),
            ]}
          />
        </>
      )}
    </Async>
  )
}
