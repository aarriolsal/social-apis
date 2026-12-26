import { useMemo, useState, type FormEvent } from 'react'
import { useParams } from 'react-router'
import type { ContentSearch, StoredPost } from '@social-apis/db/apiTypes'
import { Icon } from '../components/Icons'
import { JsonLinks } from '../components/JsonLinks'
import { EntryGrid } from '../components/library/EntryGrid'
import { EntryList, PagedEntries } from '../components/library/PagedEntries'
import { LoadMore } from '../components/LoadMore'
import { NotFound } from '../components/NotFound'
import { Async } from '../components/States'
import { Tabs } from '../components/Tabs'
import { apiGet, useApi } from '../lib/api'
import { archiveApi, storedEntry } from '../networks/archive'
import type { FeedEntry } from '../lib/feed'
import { formatCount } from '../lib/format'
import { useFollowing, useRecordVisit, type LibraryItem } from '../lib/library'
import { useTab } from '../lib/useTab'
import { useUpdateParams } from '../lib/useUpdateParams'
import type { Network } from '../networks'
import type { ProfileTab, ProfileView } from '../networks/types'
import { t } from '../lib/i18n'
import { errorMessage } from '../lib/errors'
import { ProfileHeader } from './ProfileHeader'

const libraryItem = (network: Network, view: ProfileView): Omit<LibraryItem, 'at'> => ({
  kind: 'profile',
  key: view.username,
  label: `@${view.username}`,
  sublabel: view.name && view.name !== view.username ? view.name : undefined,
  image: view.avatar ?? undefined,
  path: `/${network.id}/@${view.username}`,
})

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

// The endpoint a tab shows: its search's when it's searched.
const tabPath = (tab: ProfileTab, query: string) => (tab.search && query ? tab.search.path(query) : tab.path)

// What a tab shows: why it can't, its own view, or its posts.
const TabBody = ({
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
  if (tab.unavailable) return <p className="empty">{tab.unavailable}</p>
  if (tab.View) return <tab.View key={`${username}:${tab.id}`} username={username} />
  return <TabPosts key={`${username}:${tab.id}`} network={network} tab={tab} username={username} query={query} onSearch={onSearch} />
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
      <ProfileHeader network={network} view={view} data={data} item={libraryItem(network, view)} />
      {Below && <Below profile={data} />}
      {view.closed ? (
        <p className="hint">{view.closed}</p>
      ) : (
        shown && (
          <>
            {tabs.length > 1 && <Tabs tabs={tabs} current={current} onSelect={select} />}
            <TabBody
              network={network}
              tab={shown}
              username={view.username}
              query={query}
              onSearch={(next) => update({ q: next || null })}
            />
          </>
        )
      )}
      <JsonLinks
        paths={[path(view.username), ...(shown && !view.closed ? [tabPath(shown, query)] : []), ...(paths?.(view.username) ?? [])]}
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
