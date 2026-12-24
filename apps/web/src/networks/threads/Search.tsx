import { useSearchParams } from 'react-router'
import type { ThreadsSearchPosts, ThreadsSearchProfiles } from '@social-apis/threads/api-types'
import { JsonLinks } from '../../components/JsonLinks'
import { ProfileList } from '../../components/ProfileList'
import { Async } from '../../components/States'
import { Tabs } from '../../components/Tabs'
import { useTab, type Tab } from '../../lib/useTab'
import { useApi } from '../../lib/api'
import { threadsApi } from './api'
import { useRecordVisit } from '../../lib/library'
import { SearchResults } from './SearchResults'

type SearchTab = 'threads' | 'profiles'

const TABS: Tab<SearchTab>[] = [
  { id: 'threads', label: 'Hilos' },
  { id: 'profiles', label: 'Perfiles' },
]

export const ThreadsSearchPage = () => {
  const [params] = useSearchParams()
  const query = params.get('q')?.trim() ?? ''
  const [tab, setTab] = useTab(TABS)
  useRecordVisit(
    'threads',
    query ? { kind: 'search', key: query, label: `«${query}»`, path: `/threads/search?q=${encodeURIComponent(query)}` } : null,
  )

  const threads = useApi<ThreadsSearchPosts>(query && tab === 'threads' ? threadsApi.search(query) : null)
  const profiles = useApi<ThreadsSearchProfiles>(query && tab === 'profiles' ? threadsApi.searchUsers(query) : null)

  if (!query) return <p className="empty">Escribe algo en el buscador.</p>

  return (
    <>
      <header className="page-header">
        <p className="muted">Resultados de búsqueda</p>
        <h1>{query}</h1>
      </header>
      <Tabs tabs={TABS} current={tab} onSelect={setTab} sticky />
      {tab === 'threads' ? (
        <Async state={threads}>{(data) => <SearchResults threads={data.threads} empty="Sin resultados." />}</Async>
      ) : (
        <Async state={profiles}>{(data) => <ProfileList profiles={data.profiles} />}</Async>
      )}
      <JsonLinks paths={[tab === 'threads' ? threadsApi.search(query) : threadsApi.searchUsers(query)]} />
    </>
  )
}
