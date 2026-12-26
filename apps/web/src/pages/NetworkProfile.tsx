import { useMemo, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import type { ContentSearch, StoredPost } from '@social-apis/db/apiTypes'
import { Avatar, VerifiedBadge } from '../components/Avatar'
import { FollowButton } from '../components/FollowButton'
import { Icon } from '../components/Icons'
import { JsonLinks } from '../components/JsonLinks'
import { EntryGrid } from '../components/library/EntryGrid'
import { EntryList, PagedEntries } from '../components/library/PagedEntries'
import { LoadMore } from '../components/LoadMore'
import { NotFound } from '../components/NotFound'
import { ProfileLinks } from '../components/ProfileLinks'
import { RichText } from '../components/RichText'
import { Async } from '../components/States'
import { Tabs } from '../components/Tabs'
import { apiGet, useApi } from '../lib/api'
import { archiveApi, storedEntry } from '../networks/archive'
import type { FeedEntry } from '../lib/feed'
import { formatCount, formatFullCount } from '../lib/format'
import { useFollowing, useRecordVisit, type LibraryItem } from '../lib/library'
import { useTab } from '../lib/useTab'
import { useUpdateParams } from '../lib/useUpdateParams'
import type { Network } from '../networks'
import type { ProfileTab, ProfileView } from '../networks/types'
import { t } from '../lib/i18n'
import { errorMessage } from '../lib/errors'

const libraryItem = (network: Network, view: ProfileView): Omit<LibraryItem, 'at'> => ({
  kind: 'profile',
  key: view.username,
  label: `@${view.username}`,
  sublabel: view.name && view.name !== view.username ? view.name : undefined,
  image: view.avatar ?? undefined,
  path: `/${network.id}/@${view.username}`,
})

const Stat = ({ value, label }: { value: number | null | undefined; label: string }) =>
  value == null ? null : (
    <span>
      <strong title={formatFullCount(value)}>{formatCount(value)}</strong> {label}
    </span>
  )

// A profile's header, the same in every network: who it is, what it says, its counts and
// links. Media networks show its picture big beside it, as Instagram and TikTok do.
const ProfileHeader = ({ network, view, data }: { network: Network; view: ProfileView; data: unknown }) => {
  const { Avatar: CustomAvatar, Extra } = network.profile
  const media = network.type === 'media'
  const size = media ? 112 : 84
  const picture = CustomAvatar ? <CustomAvatar profile={data} size={size} /> : <Avatar src={view.avatar} name={view.username} size={size} />
  return (
    <section className={media ? 'profile-header with-photo' : 'profile-header'}>
      {view.banner && <img className="profile-banner" src={view.banner} alt="" referrerPolicy="no-referrer" />}
      <div className="profile-main">
        <div className="profile-top">
          <div>
            <h1>{view.name || view.username}</h1>
            <p className="profile-handle">
              @{view.username}
              {view.verified && <VerifiedBadge />}
              {view.notes?.map((note) => (
                <span key={note} className="muted">
                  {' '}
                  · {note}
                </span>
              ))}
            </p>
          </div>
          {!media && picture}
        </div>
        {view.live && (
          <a href={view.live} target="_blank" rel="noreferrer noopener" className="live-badge">
            {t('postPage.liveNow')}
          </a>
        )}
        {view.bio && <RichText text={view.bio} links={network.textLinks} />}
        {view.links && view.links.length > 0 && (
          <div>
            <ProfileLinks links={view.links} />
          </div>
        )}
        {view.facts && view.facts.length > 0 && (
          <p className="profile-stats">
            {view.facts.map((fact) =>
              fact.href ? (
                <a key={fact.text} href={fact.href} target="_blank" rel="noreferrer noopener" className="profile-link">
                  {fact.icon && <Icon name={fact.icon} size={14} />} {fact.text}
                </a>
              ) : (
                <span key={fact.text} className={fact.muted ? 'muted' : undefined}>
                  {fact.text}
                </span>
              ),
            )}
          </p>
        )}
        {view.stats.some((stat) => stat.value != null) && (
          <p className="profile-stats">
            {view.stats.map((stat) => (
              <Stat key={stat.label} value={stat.value} label={stat.label} />
            ))}
          </p>
        )}
        <div className="profile-actions">
          {view.followable !== false && <FollowButton network={network.id} item={libraryItem(network, view)} />}
          {view.url && (
            <a href={view.url} target="_blank" rel="noreferrer noopener" className="text-button">
              <Icon name="external" size={14} /> {t('postPage.viewOn', { network: network.name })}
            </a>
          )}
        </div>
        {view.chips && view.chips.length > 0 && (
          <ul className="chips" aria-label={t('postPage.topics')}>
            {view.chips.map((chip) => (
              <li key={chip.to}>
                <Link to={chip.to} className="chip">
                  {chip.label}
                </Link>
              </li>
            ))}
          </ul>
        )}
        {Extra && <Extra profile={data} />}
      </div>
      {media && picture}
    </section>
  )
}

// What the archive kept of the profile (newest first) but those shown above, 20 at a time.
const KeptPosts = ({ network, username, shown }: { network: Network; username: string; shown: FeedEntry[] }) => {
  const params = new URLSearchParams({ network: network.id, author: username })
  const first = useApi<ContentSearch>(archiveApi.search(params))
  const [more, setMore] = useState<StoredPost[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (first.status !== 'success') return null
  const all = [...first.data.posts, ...more]
  const seen = new Set(shown.map((entry) => entry.id))
  const entries = all.map(storedEntry).filter((entry) => !seen.has(entry.id))
  if (!entries.length) return null
  const loadMore = async () => {
    setLoading(true)
    setError(null)
    try {
      const page = await apiGet<ContentSearch>(archiveApi.search(params, all.length))
      setMore((current) => [...current, ...page.posts])
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setLoading(false)
    }
  }
  return (
    <section className="kept-posts">
      <h3 className="kept-posts-title">
        {t('postPage.kept')} <span className="muted">{formatCount(first.data.total)}</span>
      </h3>
      {network.type === 'media' ? <EntryGrid entries={entries} shape={network.grid} /> : <EntryList entries={entries} />}
      <LoadMore hasMore={all.length < first.data.total} loading={loading} error={error} onLoad={() => void loadMore()} />
    </section>
  )
}

// A search among a tab's posts (?q= in the URL, to share or reload it).
const SearchBox = ({ query, placeholder, onSearch }: { query: string; placeholder: string; onSearch: (query: string) => void }) => {
  const [value, setValue] = useState(query)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    onSearch(value.trim())
  }
  return (
    <form className="profile-search" onSubmit={submit} role="search">
      <Icon name="search" size={16} />
      <input value={value} onChange={(event) => setValue(event.target.value)} placeholder={placeholder} aria-label={placeholder} />
      {query && (
        <button
          type="button"
          className="text-button"
          onClick={() => {
            setValue('')
            onSearch('')
          }}
        >
          {t('postPage.remove')}
        </button>
      )}
    </form>
  )
}

// A tab's posts: in a grid (media networks) or a list (text ones); with what the archive kept
// of the profile under them when it's followed and the network gives only a few.
const TabPosts = ({
  network,
  tab,
  username,
  query,
  onSearch,
}: {
  network: Network
  tab: ProfileTab
  username: string
  query: string
  onSearch: (query: string) => void
}) => {
  const { isFollowing } = useFollowing(network.id)
  const search = query ? tab.search : undefined
  const searching = Boolean(search)
  const load = search ? search.load(query) : tab.load
  const kept = tab.kept && !searching && isFollowing({ kind: 'profile', key: username })
  return (
    <>
      {tab.search && <SearchBox key={query} query={query} placeholder={tab.search.placeholder} onSearch={onSearch} />}
      <PagedEntries
        id={load === null || load === undefined ? null : `${network.id}:${username}:${tab.id}:${searching ? query : ''}`}
        load={load ?? null}
        layout={network.type === 'media' ? 'grid' : 'list'}
        shape={network.grid}
        showAuthor={tab.showAuthor}
        empty={search ? search.empty(query) : tab.empty}
        // TikTok limits bursts of requests: its next pages only once the user scrolls.
        paced={network.type === 'media'}
        after={(entries) => (
          <>
            {tab.note && !searching && !kept && <p className="hint-inline muted">{tab.note}</p>}
            {kept && <KeptPosts network={network} username={username} shown={entries} />}
          </>
        )}
      />
    </>
  )
}

const ProfileContent = ({ network, data, view }: { network: Network; data: unknown; view: ProfileView }) => {
  const { Below, useTabs, paths, path } = network.profile
  const tabs = useTabs(data)
  const [params, update] = useUpdateParams()
  const query = params.get('q')?.trim() ?? ''
  const [current, select] = useTab(tabs.length ? tabs : [{ id: 'none', label: '' }])
  const shown = tabs.find((item) => item.id === current)
  return (
    <>
      <ProfileHeader network={network} view={view} data={data} />
      {Below && <Below profile={data} />}
      {view.closed ? (
        <p className="hint">{view.closed}</p>
      ) : (
        shown && (
          <>
            {tabs.length > 1 && <Tabs tabs={tabs} current={current} onSelect={select} />}
            {shown.unavailable ? (
              <p className="empty">{shown.unavailable}</p>
            ) : shown.View ? (
              <shown.View key={`${view.username}:${shown.id}`} username={view.username} />
            ) : (
              <TabPosts
                key={`${view.username}:${shown.id}`}
                network={network}
                tab={shown}
                username={view.username}
                query={query}
                onSearch={(next) => update({ q: next || null })}
              />
            )}
          </>
        )
      )}
      <JsonLinks
        paths={[
          path(view.username),
          ...(shown && !view.closed ? [shown.search && query ? shown.search.path(query) : shown.path] : []),
          ...(paths?.(view.username) ?? []),
        ]}
      />
    </>
  )
}

// A profile of any network (/<id>/@username): its header, then its tabs, in the shape of its
// network's type (see NetworkDefinition.profile).
export const NetworkProfilePage = ({ network }: { network: Network }) => {
  const { handle = '' } = useParams()
  const username = handle.startsWith('@') ? handle.slice(1) : null
  const profile = useApi<unknown>(username ? network.profile.path(username) : null)
  const data = profile.status === 'success' ? profile.data : null
  const view = useMemo(() => (data === null ? null : network.profile.view(data)), [network, data])
  useRecordVisit(network.id, view && view.followable !== false ? libraryItem(network, view) : null)

  if (!username) return <NotFound />

  return (
    <Async
      state={profile}
      rows={2}
      notFound={
        <div className="error-state" role="status">
          <strong>{t('postPage.notFound')}</strong>
          <span>{network.profile.notFound(username)}</span>
        </div>
      }
    >
      {(data) => view && <ProfileContent key={username} network={network} data={data} view={view} />}
    </Async>
  )
}
