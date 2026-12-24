import type { CSSProperties } from 'react'
import { Link } from 'react-router'
import { Avatar, VerifiedBadge } from '../components/Avatar'
import { FeedTimeline } from '../components/library/ForYou'
import { NetworkMark } from '../components/NetworkMark'
import { Loading } from '../components/States'
import { useAccounts } from '../lib/accounts'
import type { FeedEntry } from '../lib/feed'
import { LoadMore } from '../components/LoadMore'
import { interleave, isLoading, usePagedSources, useSources, type Source, type SourceState } from '../lib/sources'
import type { FoundProfile, Network } from '../networks'
import type { PostsKind, SearchContext } from '../networks/types'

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

export type SearchView = PostsKind | 'people'

// Newest first, those without a date last.
const byDate = (entries: FeedEntry[]) => [...entries].sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''))

const hasMedia = (entry: FeedEntry) => entry.media.length > 0 || Boolean(entry.cover)

// The profiles found by some networks, merged.
const useProfiles = (networks: Network[], query: string, context: (network: Network) => SearchContext, enabled: boolean) => {
  const sources = networks.map((network) => (enabled ? network.find.profiles(query, context(network)) : null))
  const states = useSources(sources)
  const loaded = states.map((state) => (state.status === 'success' ? state.data : []))
  return { rows: mergeProfiles(networks.map((network, index) => ({ network, profiles: loaded[index] }))), states }
}

// Results of the general search for some networks (one, or all mixed), in one of its
// tabs: the most relevant posts, the latest, profiles or media. What each network finds is in its definition (`find`).
export const SearchResults = ({ networks, query, view }: { networks: Network[]; query: string; view: SearchView }) => {
  const accounts = useAccounts()
  const kind: PostsKind = view === 'people' ? 'top' : view
  const contextOf = (network: Network): SearchContext => ({
    account: accounts && accounts.some((account) => account.network === network.id && account.status === 'ok'),
    kind,
  })
  const profiles = useProfiles(networks, query, contextOf, view === 'people')
  const postSources = networks.map((network) => (view === 'people' ? null : network.find.posts(query, contextOf(network))))
  // Sources with `next` go on page after page.
  const paged = usePagedSources(postSources)
  const postStates = paged.states

  const single = networks.length === 1
  const found: FeedEntry[] = interleave(paged.lists)
  const posts = view === 'latest' ? byDate(found) : view === 'media' ? found.filter(hasMedia) : found
  const style = single ? ({ '--network': networks[0].color } as CSSProperties) : undefined
  const profileNotes = (
    <Notes items={networks.map((network, index) => ({ network, state: profiles.states[index] }))} what="perfiles" single={single} />
  )

  if (view === 'people')
    return (
      <section className="search-section" style={style}>
        {profiles.rows.length > 0 ? (
          <ProfileRows rows={profiles.rows} marks={!single} />
        ) : profiles.states.some(isLoading) ? (
          <Loading rows={3} />
        ) : (
          <p className="empty">No hay perfiles.</p>
        )}
        {profileNotes}
      </section>
    )

  return (
    <section className="search-section" style={style}>
      <FeedTimeline
        entries={posts}
        footer={
          <>
            {posts.length === 0 &&
              (postStates.some(isLoading) ? (
                <Loading rows={3} />
              ) : (
                <p className="empty">{view === 'media' ? 'No hay publicaciones con fotos o vídeos.' : 'No hay publicaciones.'}</p>
              ))}
            <Notes
              items={networks.map((network, index) => ({ network, state: postStates[index], note: noteOf(postSources[index]) }))}
              what="publicaciones"
              single={single}
            />
            {posts.length > 0 && (
              <LoadMore hasMore={paged.hasMore} loading={paged.loading} error={paged.error} onLoad={() => void paged.loadMore()} />
            )}
          </>
        }
      />
    </section>
  )
}
