import { Link } from 'react-router'
import type { InstagramPopular, InstagramSearchUsers } from '@social-apis/instagram/api-types'
import type { ThreadsSearchPosts, ThreadsSearchProfiles } from '@social-apis/threads/api-types'
import type { TikTokProfile, TikTokSearch } from '@social-apis/tiktok/api-types'
import type { XSearch, XSearchUsers, XTrending } from '@social-apis/x/api-types'
import { Avatar, VerifiedBadge } from '../components/Avatar'
import { FeedTimeline } from '../components/library/ForYou'
import { NetworkMark } from '../components/NetworkMark'
import { Loading } from '../components/States'
import { instagramApi, threadsApi, tiktokApi, useApi, xApi, type ApiState } from '../lib/api'
import { interleave, type FeedEntry } from '../lib/feed'
import { popularSlug } from '../lib/format'
import { networkById } from '../networks'
import { instagramEntry } from './instagram/feed'
import { threadsEntry } from './threads/feed'
import { tiktokEntry } from './tiktok/feed'
import { useTikTokAccount } from './tiktok/shared'
import { xEntry } from './x/feed'
import { useXAccount } from './x/shared'

type Profile = { username: string; name: string | null; bio: string | null; verified: boolean; avatar: string | null }

// One account in the mixed list. A Threads account is its owner's Instagram account
// (and Instagram's profiles come from Threads' search), so the same @name there is one
// row with both; on X or TikTok the same @name may be someone else.
type MixedProfile = Profile & { networks: string[] }

// What a network gave for the query: still loading, failed, nothing to search, or results.
type Source<T> = { network: string; state: ApiState<T[]> | { status: 'skipped'; reason: string } }

const map = <T, U>(state: ApiState<T>, fn: (data: T) => U[]): ApiState<U[]> =>
  state.status === 'success' ? { ...state, data: fn(state.data) } : state

const loaded = <T,>(sources: Source<T>[]) => sources.map((source) => (source.state.status === 'success' ? source.state.data : []))

const mixProfiles = (lists: { network: string; profiles: Profile[] }[]) => {
  const byName = new Map<string, MixedProfile>()
  for (const { network, profile } of interleave(lists.map(({ network, profiles }) => profiles.map((profile) => ({ network, profile }))))) {
    const shared = network === 'threads' || network === 'instagram'
    const key = `${shared ? 'meta' : network}:${profile.username.toLowerCase()}`
    const seen = byName.get(key)
    if (seen) {
      if (!seen.networks.includes(network)) seen.networks.push(network)
      seen.avatar ??= profile.avatar
      seen.bio ||= profile.bio
    } else byName.set(key, { ...profile, networks: [network] })
  }
  return [...byName.values()]
}

const pathOf = (network: string, username: string) => `/${network}/@${username}`

const MixedProfiles = ({ profiles }: { profiles: MixedProfile[] }) => (
  <ul className="profile-list">
    {profiles.map((profile) => (
      <li key={`${profile.networks[0]}:${profile.username}`} className="mixed-profile">
        <Link to={pathOf(profile.networks[0], profile.username)} className="profile-row">
          <Avatar src={profile.avatar} name={profile.username} size={44} />
          <span className="profile-row-text">
            <span className="profile-row-name">
              <strong>{profile.username}</strong>
              {profile.verified && <VerifiedBadge />}
            </span>
            {profile.name && <span className="muted">{profile.name}</span>}
            {profile.bio && <span className="profile-row-bio">{profile.bio}</span>}
          </span>
        </Link>
        <span className="mixed-profile-networks">
          {profile.networks.map((network) => {
            const info = networkById(network)
            return (
              <Link key={network} to={pathOf(network, profile.username)} title={`Ver en ${info?.name ?? network}`}>
                <NetworkMark network={info ?? { id: network, name: network }} size={18} />
              </Link>
            )
          })}
        </span>
      </li>
    ))}
  </ul>
)

// Which networks are still loading, failed or couldn't be searched, under a column.
const Status = <T,>({ sources, what }: { sources: Source<T>[]; what: string }) => {
  const name = (network: string) => networkById(network)?.name ?? network
  const loading = sources.filter((source) => source.state.status === 'loading' || source.state.status === 'idle')
  return (
    <>
      {loading.length > 0 && <p className="muted load-more">Cargando {what} de {loading.map((source) => name(source.network)).join(', ')}…</p>}
      {sources.map(({ network, state }) =>
        state.status === 'error' ? (
          <p key={network} className="muted feed-failed">
            {name(network)}: {state.error.status === 404 ? `sin resultados.` : `no se pudo cargar (${state.error.message}).`}
          </p>
        ) : state.status === 'skipped' ? (
          <p key={network} className="muted feed-failed">
            {name(network)}: {state.reason}
          </p>
        ) : null,
      )}
    </>
  )
}

// «Todas» in the general search: the profiles and the posts of every network, mixed
// (one from each network in turn), in two columns like a single network's tab.
export const AllResults = ({ query }: { query: string }) => {
  const xConnected = useXAccount()
  const tiktokConnected = useTikTokAccount()
  const slug = popularSlug(query)
  const tiktokName = query.replace(/^@/, '')
  const tiktokNameValid = /^[A-Za-z0-9_.]{2,40}$/.test(tiktokName)

  const threadsProfiles = useApi<ThreadsSearchProfiles>(threadsApi.searchUsers(query))
  const threadsPosts = useApi<ThreadsSearchPosts>(threadsApi.search(query))
  const instagramProfiles = useApi<InstagramSearchUsers>(instagramApi.searchUsers(query))
  const instagramPosts = useApi<InstagramPopular>(slug ? instagramApi.popular(slug) : null)
  const xProfiles = useApi<XSearchUsers>(xApi.searchUsers(query))
  const xSearch = useApi<XSearch>(xConnected ? xApi.search(query, 'top') : null)
  const xTrending = useApi<XTrending>(xConnected === false ? xApi.trending('week', 'es', { topic: query }) : null)
  const tiktokSearch = useApi<TikTokSearch>(tiktokConnected ? tiktokApi.search(query, 'top') : null)
  const tiktokUser = useApi<TikTokProfile>(tiktokConnected === false && tiktokNameValid ? tiktokApi.user(tiktokName) : null)

  const profileSources: Source<Profile>[] = [
    {
      network: 'threads',
      state: map(threadsProfiles, (data) =>
        data.profiles.map((p) => ({ username: p.username, name: p.full_name, bio: p.biography, verified: Boolean(p.is_verified), avatar: p.profile_pic_url })),
      ),
    },
    {
      network: 'instagram',
      state: map(instagramProfiles, (data) =>
        data.profiles.map((p) => ({ username: p.username, name: p.full_name, bio: p.biography, verified: Boolean(p.is_verified), avatar: p.profile_pic_url })),
      ),
    },
    {
      network: 'x',
      state: map(xProfiles, (data) =>
        data.profiles.map((p) => ({ username: p.username, name: p.name, bio: p.bio, verified: p.is_verified, avatar: p.avatar_url })),
      ),
    },
    {
      network: 'tiktok',
      state: tiktokConnected
        ? map(tiktokSearch, (data) =>
            data.users.map((u) => ({ username: u.username, name: u.name, bio: u.bio, verified: u.is_verified, avatar: u.avatar_url })),
          )
        : !tiktokNameValid
          ? { status: 'skipped', reason: 'sin cuenta solo se encuentra un @nombre exacto.' }
          : tiktokUser.status === 'error' && tiktokUser.error.status === 404
            ? { status: 'success', data: [] }
            : map(tiktokUser, (u) => [{ username: u.username, name: u.name, bio: u.bio, verified: u.is_verified, avatar: u.avatar_url }]),
    },
  ]

  const postSources: Source<FeedEntry>[] = [
    { network: 'threads', state: map(threadsPosts, (data) => data.threads.map((post) => threadsEntry(post))) },
    {
      network: 'instagram',
      state: slug
        ? map(instagramPosts, (data) => data.reels.map((reel) => instagramEntry(reel)))
        : { status: 'skipped', reason: `no tiene reels populares para «${query}».` },
    },
    {
      network: 'x',
      state: xConnected
        ? map(xSearch, (data) => data.posts.map((post) => xEntry(post)))
        : map(xTrending, (data) => data.posts.map((post) => xEntry(post))),
    },
    {
      network: 'tiktok',
      state:
        tiktokConnected === false
          ? { status: 'skipped', reason: 'sin cuenta no deja buscar vídeos.' }
          : map(tiktokSearch, (data) => data.videos.map((video) => tiktokEntry(video))),
    },
  ]

  const profiles = mixProfiles(profileSources.map((source, index) => ({ network: source.network, profiles: loaded(profileSources)[index] })))
  const posts = interleave(loaded(postSources))
  const anyLoading = (sources: Source<unknown>[]) => sources.some((source) => source.state.status === 'loading' || source.state.status === 'idle')

  return (
    <div className="search-columns">
      <section className="search-column">
        <h2 className="search-column-title">Perfiles</h2>
        {profiles.length > 0 ? <MixedProfiles profiles={profiles} /> : anyLoading(profileSources) ? <Loading rows={2} /> : <p className="empty">No hay perfiles.</p>}
        <Status sources={profileSources} what="perfiles" />
      </section>
      <section className="search-column">
        <h2 className="search-column-title">Publicaciones</h2>
        {posts.length > 0 ? <FeedTimeline entries={posts} /> : anyLoading(postSources) ? <Loading rows={3} /> : <p className="empty">No hay publicaciones.</p>}
        <Status sources={postSources} what="publicaciones" />
        {xConnected === false && (
          <p className="muted feed-failed">X: sin cuenta salen sus posts en tendencia esta semana sobre «{query}».</p>
        )}
      </section>
    </div>
  )
}
