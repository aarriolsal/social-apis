import type { CSSProperties } from 'react'
import { Link } from 'react-router'
import { Avatar, VerifiedBadge } from '../components/Avatar'
import { FeedTimeline } from '../components/library/ForYou'
import { NetworkMark } from '../components/NetworkMark'
import { Loading } from '../components/States'
import { useAccounts } from '../lib/accounts'
import type { FeedEntry } from '../lib/feed'
import { interleave, isLoading, useSources, type Source, type SourceState } from '../lib/sources'
import type { FoundProfile, Network } from '../networks'

// One account in the profiles column, with the networks it is on (Threads and Instagram
// share accounts: the same @name there is one person; on others it may be someone else).
type ProfileRow = FoundProfile & { networks: Network[] }

const mergeProfiles = (lists: { network: Network; profiles: FoundProfile[] }[]) => {
  const rows = new Map<string, ProfileRow>()
  const mixed = interleave(lists.map(({ network, profiles }) => profiles.map((profile) => ({ network, profile }))))
  for (const { network, profile } of mixed) {
    const key = `${network.find.accountGroup ?? network.id}:${profile.username.toLowerCase()}`
    const row = rows.get(key)
    if (!row) rows.set(key, { ...profile, networks: [network] })
    else {
      if (!row.networks.includes(network)) row.networks.push(network)
      row.avatar ??= profile.avatar
      row.bio ||= profile.bio
    }
  }
  return [...rows.values()]
}

const profilePath = (network: Network, username: string) => `${network.path}/@${username}`

const ProfileRows = ({ rows, marks }: { rows: ProfileRow[]; marks: boolean }) => (
  <ul className="profile-list">
    {rows.map((row) => (
      <li key={`${row.networks[0].id}:${row.username}`} className={marks ? 'mixed-profile' : undefined}>
        <Link to={profilePath(row.networks[0], row.username)} className="profile-row">
          <Avatar src={row.avatar} name={row.username} size={44} />
          <span className="profile-row-text">
            <span className="profile-row-name">
              <strong>{row.username}</strong>
              {row.verified && <VerifiedBadge />}
            </span>
            {row.name && <span className="muted">{row.name}</span>}
            {row.bio && <span className="profile-row-bio">{row.bio}</span>}
          </span>
        </Link>
        {marks && (
          <span className="mixed-profile-networks">
            {row.networks.map((network) => (
              <Link key={network.id} to={profilePath(network, row.username)} title={`Ver en ${network.name}`}>
                <NetworkMark network={network} size={18} />
              </Link>
            ))}
          </span>
        )}
      </li>
    ))}
  </ul>
)

// Under a column: which networks are still loading, failed, can't search, or explain
// where their results come from.
const Notes = <T,>({
  items,
  what,
  single,
}: {
  items: { network: Network; state: SourceState<T>; note?: string }[]
  what: string
  single: boolean
}) => {
  const prefix = (network: Network) => (single ? '' : `${network.name}: `)
  const loading = items.filter(({ state }) => isLoading(state))
  return (
    <>
      {!single && loading.length > 0 && (
        <p className="muted load-more">
          Cargando {what} de {loading.map(({ network }) => network.name).join(', ')}…
        </p>
      )}
      {items.map(({ network, state, note }) => {
        const text =
          state.status === 'error'
            ? `no se pudo cargar (${state.error.message}).`
            : state.status === 'unavailable'
              ? state.reason
              : state.status === 'success' && note
                ? note
                : null
        return (
          text && (
            <p key={network.id} className="muted feed-failed">
              {prefix(network)}
              {single ? text.charAt(0).toUpperCase() + text.slice(1) : text}
            </p>
          )
        )
      })}
    </>
  )
}

const noteOf = (item: Source<unknown>) => (item && 'note' in item ? item.note : undefined)

// Results of the general search for some networks (one, or all mixed): their profiles
// and their posts, side by side. What each network finds is in its definition (`find`).
export const SearchResults = ({ networks, query }: { networks: Network[]; query: string }) => {
  const accounts = useAccounts()
  const contextOf = (network: Network) => ({
    account: accounts && accounts.some((account) => account.network === network.id && account.status === 'ok'),
  })
  const profileSources = networks.map((network) => network.find.profiles(query, contextOf(network)))
  const postSources = networks.map((network) => network.find.posts(query, contextOf(network)))
  const profileStates = useSources(profileSources)
  const postStates = useSources(postSources)

  const single = networks.length === 1
  const loaded = <T,>(states: SourceState<T[]>[]) => states.map((state) => (state.status === 'success' ? state.data : []))
  const rows = mergeProfiles(networks.map((network, index) => ({ network, profiles: loaded(profileStates)[index] })))
  const posts: FeedEntry[] = interleave(loaded(postStates))
  const more = single ? networks[0].find.more?.(query) : undefined

  return (
    <div className="search-columns" style={single ? ({ '--network': networks[0].color } as CSSProperties) : undefined}>
      <section className="search-column">
        <h2 className="search-column-title">Perfiles</h2>
        {rows.length > 0 ? (
          <ProfileRows rows={rows} marks={!single} />
        ) : profileStates.some(isLoading) ? (
          <Loading rows={2} />
        ) : (
          <p className="empty">No hay perfiles.</p>
        )}
        <Notes items={networks.map((network, index) => ({ network, state: profileStates[index] }))} what="perfiles" single={single} />
      </section>
      <section className="search-column">
        <h2 className="search-column-title">{single ? networks[0].find.postsLabel : 'Publicaciones'}</h2>
        {posts.length > 0 ? (
          <FeedTimeline entries={posts} />
        ) : postStates.some(isLoading) ? (
          <Loading rows={3} />
        ) : (
          <p className="empty">No hay publicaciones.</p>
        )}
        <Notes
          items={networks.map((network, index) => ({ network, state: postStates[index], note: noteOf(postSources[index]) }))}
          what="publicaciones"
          single={single}
        />
        {more && (
          <p className="see-more">
            <Link to={more.to}>{more.label} →</Link>
          </p>
        )}
      </section>
    </div>
  )
}
