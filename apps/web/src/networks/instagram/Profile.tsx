import { Link, useParams } from 'react-router'
import type { InstagramProfile, InstagramProfileReels, InstagramSimilarAccounts } from '@social-apis/instagram/api-types'
import { Avatar, VerifiedBadge } from '../../components/Avatar'
import { FollowButton } from '../../components/FollowButton'
import { Icon } from '../../components/Icons'
import { JsonLinks } from '../../components/JsonLinks'
import { RichText } from '../../components/RichText'
import { Async } from '../../components/States'
import { useApi } from '../../lib/api'
import { instagramApi } from './api'
import { formatCount, formatFullCount } from '../../lib/format'
import { resolveInstagramLink } from './links'
import { useRecordVisit, type LibraryItem } from '../../lib/library'
import { NotFound } from '../../components/NotFound'
import { PagedMediaGrid } from './PagedMediaGrid'
import { INSTAGRAM_LINKS, NETWORK } from './shared'
import { Tabs } from '../../components/Tabs'
import { useTab, type Tab } from '../../lib/useTab'

type ProfileTab = 'posts' | 'reels'

const TABS: Tab<ProfileTab>[] = [
  { id: 'posts', label: 'Publicaciones' },
  { id: 'reels', label: 'Reels' },
]

// Its reels (the «Reels» tab of Instagram, with plays), page after page.
const ProfileReels = ({ username }: { username: string }) => {
  const first = useApi<InstagramProfileReels>(instagramApi.userReels(username))
  return (
    <Async state={first} rows={2}>
      {(data) => (
        <PagedMediaGrid
          initial={data.reels}
          cursor={data.next_cursor}
          pathFor={(cursor) => instagramApi.userReels(username, cursor)}
          empty="Este perfil no tiene reels."
        />
      )}
    </Async>
  )
}

const libraryItem = (profile: InstagramProfile): Omit<LibraryItem, 'at'> => ({
  kind: 'profile',
  key: profile.username,
  label: `@${profile.username}`,
  sublabel: profile.full_name || undefined,
  image: profile.profile_pic_url,
  path: `/instagram/@${profile.username}`,
})

const Count = ({ value, label }: { value: number | null; label: string }) =>
  value == null ? null : (
    <span>
      <strong title={formatFullCount(value)}>{formatCount(value)}</strong> {label}
    </span>
  )

const ProfileHeader = ({ profile }: { profile: InstagramProfile }) => (
  <section className="profile-header">
    <div className="profile-top">
      <div>
        <h1>{profile.full_name || profile.username}</h1>
        <p className="profile-handle">
          @{profile.username}
          {profile.is_verified && <VerifiedBadge />}
          {profile.pronouns.length > 0 && <span className="muted"> · {profile.pronouns.join('/')}</span>}
        </p>
      </div>
      <Avatar src={profile.profile_pic_url} name={profile.username} size={84} />
    </div>
    {profile.biography && <RichText text={profile.biography} links={INSTAGRAM_LINKS} />}
    <p className="profile-stats">
      <Count value={profile.followers} label="seguidores" />
      <Count value={profile.following} label="seguidos" />
    </p>
    {(profile.links.length > 0 || profile.threads_username || profile.facebook_page) && (
      <p className="profile-stats">
        {profile.links.map((link) => {
          const label = link.title || link.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')
          // Links to Instagram itself open here.
          const internal = resolveInstagramLink(link.url)
          return internal ? (
            <Link key={link.url} to={internal} className="profile-link">
              <Icon name="link" size={14} /> {label}
            </Link>
          ) : (
            <a key={link.url} href={link.url} target="_blank" rel="noreferrer noopener" className="profile-link">
              <Icon name="link" size={14} /> {label}
            </a>
          )
        })}
        {profile.threads_username && (
          <a href={`/threads/@${profile.threads_username}`} className="profile-link">
            <Icon name="link" size={14} /> Threads
          </a>
        )}
        {profile.facebook_page && (
          <a
            href={`https://www.facebook.com/${profile.facebook_page.id}`}
            target="_blank"
            rel="noreferrer noopener"
            className="profile-link"
          >
            <Icon name="external" size={14} /> {profile.facebook_page.name}
          </a>
        )}
      </p>
    )}
    <div className="profile-actions">
      <FollowButton network={NETWORK} item={libraryItem(profile)} />
      <a href={profile.url} target="_blank" rel="noreferrer noopener" className="text-button">
        <Icon name="external" size={14} /> Ver en Instagram
      </a>
    </div>
    {profile.highlights.length > 0 && (
      <ul className="highlights" aria-label="Historias destacadas">
        {profile.highlights.map((highlight) => (
          <li key={highlight.id}>
            <Avatar src={highlight.cover_url} name={highlight.title} size={64} />
            <span>{highlight.title}</span>
          </li>
        ))}
      </ul>
    )}
  </section>
)

// "Suggested for you" accounts, in a row of avatars like Instagram's.
const SimilarAccounts = ({ username }: { username: string }) => {
  const similar = useApi<InstagramSimilarAccounts>(instagramApi.similar(username))
  // An extra: if Instagram does not give them, the section just does not show.
  if (similar.status !== 'success' || !similar.data.accounts.length) return null

  return (
    <>
      <h2 className="section-title">Cuentas similares</h2>
      <ul className="account-row">
        {similar.data.accounts.map((account) => (
          <li key={account.username}>
            <Link to={`/instagram/@${account.username}`} title={account.full_name ?? account.username}>
              <Avatar src={account.profile_pic_url} name={account.username} size={64} />
              <span>
                {account.username}
                {account.is_verified && <VerifiedBadge />}
              </span>
              {account.full_name && <small className="muted">{account.full_name}</small>}
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}

export const InstagramProfilePage = () => {
  const { handle = '' } = useParams()
  const username = handle.startsWith('@') ? handle.slice(1) : null
  const profile = useApi<InstagramProfile>(username ? instagramApi.user(username) : null)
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
            <span>Instagram no tiene un perfil público con el nombre @{username}.</span>
          </div>
        }
      >
        {(data) => (
          <>
            <ProfileHeader profile={data} />
            {data.is_private ? (
              <p className="empty">Esta cuenta es privada.</p>
            ) : (
              <>
                <Tabs tabs={TABS} current={tab} onSelect={setTab} />
                {tab === 'reels' ? (
                  <ProfileReels key={data.username} username={data.username} />
                ) : (
                  // Instagram's grid mixes in the reels: here they have their own tab.
                  <PagedMediaGrid
                    key={data.username}
                    initial={data.posts}
                    cursor={data.posts_cursor}
                    pathFor={(cursor) => instagramApi.userPosts(data.username, cursor)}
                    show={(post) => !post.is_reel}
                    empty="Este perfil no tiene publicaciones (aparte de los reels)."
                  />
                )}
              </>
            )}
            <SimilarAccounts username={data.username} />
          </>
        )}
      </Async>
      <JsonLinks paths={[instagramApi.user(username), ...(tab === 'reels' ? [instagramApi.userReels(username)] : [])]} />
    </>
  )
}
