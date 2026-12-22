import { Link, useSearchParams } from 'react-router'
import type { XSearch } from '@social-apis/x/api-types'
import { JsonLinks } from '../../components/JsonLinks'
import { ProfileList } from '../../components/ProfileList'
import { Async } from '../../components/States'
import { Tabs } from '../../components/Tabs'
import { useApi, xApi, type ApiState } from '../../lib/api'
import { useTab, type Tab } from '../../lib/useTab'
import { PostList } from './PostCard'

type SearchType = 'top' | 'latest' | 'people' | 'media'

const SEARCH_TABS: Tab<SearchType>[] = [
  { id: 'top', label: 'Destacados' },
  { id: 'latest', label: 'Recientes' },
  { id: 'people', label: 'Personas' },
  { id: 'media', label: 'Multimedia' },
]

// What to show when the search needs an account (412) or X logged it out.
export const AccountNeeded = ({ state }: { state: ApiState<unknown> }) => {
  if (state.status !== 'error' || !['account_required', 'session_expired'].includes(state.error.code ?? '')) return null
  return (
    <div className="error-state" role="status">
      <strong>{state.error.code === 'session_expired' ? 'La sesión de X ha caducado' : 'Hace falta una cuenta de X'}</strong>
      <span>
        Sin sesión X no deja buscar. <Link to="/accounts">Conecta una cuenta en «Cuentas»</Link> y vuelve a intentarlo.
      </span>
    </div>
  )
}

// Results of one X search, as posts or (people tab) profiles.
export const XSearchResults = ({ query, type, limit }: { query: string; type: SearchType; limit?: number }) => {
  const results = useApi<XSearch>(xApi.search(query, type))
  if (results.status === 'error' && ['account_required', 'session_expired'].includes(results.error.code ?? '')) {
    return <AccountNeeded state={results} />
  }
  return (
    <Async state={results} rows={3}>
      {(data) =>
        type === 'people' ? (
          <ProfileList
            profiles={(limit ? data.users.slice(0, limit) : data.users).map((user) => ({
              username: user.username,
              full_name: user.name,
              biography: user.bio,
              is_verified: user.is_verified,
              profile_pic_url: user.avatar_url,
            }))}
            pathFor={(username) => `/x/@${username}`}
          />
        ) : (
          <PostList posts={limit ? data.posts.slice(0, limit) : data.posts} empty="Sin resultados." />
        )
      }
    </Async>
  )
}

export const XSearchPage = () => {
  const [params] = useSearchParams()
  const query = params.get('q')?.trim() ?? ''
  const [type, setType] = useTab(SEARCH_TABS)

  if (!query) return <p className="empty">Escribe algo en el buscador.</p>

  return (
    <>
      <header className="page-header">
        <p className="muted">Búsqueda en X (con tu cuenta)</p>
        <h1>{query}</h1>
      </header>
      <Tabs tabs={SEARCH_TABS} current={type} onSelect={setType} />
      <XSearchResults key={`${query}:${type}`} query={query} type={type} />
      <JsonLinks paths={[xApi.search(query, type)]} />
    </>
  )
}
