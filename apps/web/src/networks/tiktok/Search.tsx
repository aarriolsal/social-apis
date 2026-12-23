import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { AccountTag } from '../../components/AccountTag'
import { useAccountName } from '../../lib/accounts'
import { useRecordVisit } from '../../lib/library'
import type { TikTokSearch } from '@social-apis/tiktok/api-types'
import { JsonLinks } from '../../components/JsonLinks'
import { ProfileList } from '../../components/ProfileList'
import { Async } from '../../components/States'
import { Tabs } from '../../components/Tabs'
import { useApi } from '../../lib/api'
import { tiktokApi } from './api'
import { useTab, type Tab } from '../../lib/useTab'
import { AccountGate } from './AccountNeeded'
import { needsAccount } from './shared'
import { VideoGrid } from './VideoGrid'

type SearchType = 'top' | 'videos' | 'users'

const SEARCH_TABS: Tab<SearchType>[] = [
  { id: 'top', label: 'Destacados' },
  { id: 'videos', label: 'Vídeos' },
  { id: 'users', label: 'Usuarios' },
]

// Results of one TikTok search (needs an account): videos and, if any, people. `show`:
// only the people or only the videos (the general search shows them apart).
export const TikTokSearchResults = ({
  query,
  type,
  limit,
  show,
}: {
  query: string
  type: SearchType
  limit?: number
  show?: 'users' | 'videos'
}) => {
  const [attempt, setAttempt] = useState(0)
  const results = useApi<TikTokSearch>(tiktokApi.search(query, type), attempt)
  if (needsAccount(results)) return <AccountGate state={results} what="buscar" onRetry={() => setAttempt(attempt + 1)} />
  return (
    <Async state={results} rows={3}>
      {(data) => (
        <>
          {show !== 'videos' && data.users.length > 0 && (
            <ProfileList
              profiles={(type === 'users' || show === 'users' ? data.users : data.users.slice(0, 3)).map((user) => ({
                username: user.username,
                full_name: user.name,
                biography: user.bio,
                is_verified: user.is_verified,
                profile_pic_url: user.avatar_url,
              }))}
              pathFor={(username) => `/tiktok/@${username}`}
            />
          )}
          {show === 'users' && !data.users.length && <p className="empty">Sin perfiles.</p>}
          {type !== 'users' && show !== 'users' && (
            <VideoGrid videos={limit ? data.videos.slice(0, limit) : data.videos} showAuthor empty="Sin resultados." />
          )}
          {type === 'users' && !data.users.length && <p className="empty">Sin resultados.</p>}
        </>
      )}
    </Async>
  )
}

export const TikTokSearchPage = () => {
  const [params] = useSearchParams()
  const query = params.get('q')?.trim() ?? ''
  const [type, setType] = useTab(SEARCH_TABS)
  const account = useAccountName('tiktok')
  useRecordVisit(
    'tiktok',
    query && account !== undefined
      ? { kind: 'search', key: query, label: `«${query}»`, path: `/tiktok/search?q=${encodeURIComponent(query)}`, account: account || null }
      : null,
  )

  if (!query) return <p className="empty">Escribe algo en el buscador.</p>

  return (
    <>
      <header className="page-header">
        <h1>{query}</h1>
        {account != null && <AccountTag username={account} />}
      </header>
      <Tabs tabs={SEARCH_TABS} current={type} onSelect={setType} />
      <TikTokSearchResults key={`${query}:${type}`} query={query} type={type} />
      <JsonLinks paths={[tiktokApi.search(query, type)]} />
    </>
  )
}
