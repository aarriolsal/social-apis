import { Link, useSearchParams } from 'react-router'
import type { XSearch, XTrending } from '@social-apis/x/api-types'
import { JsonLinks } from '../../components/JsonLinks'
import { ProfileList } from '../../components/ProfileList'
import { Async } from '../../components/States'
import { Tabs } from '../../components/Tabs'
import { useApi, type ApiState } from '../../lib/api'
import { xApi } from './api'
import { useTab, type Tab } from '../../lib/useTab'
import { PostList } from './PostCard'
import { PagedPostList } from './PagedPostList'
import { LoadMore } from '../../components/LoadMore'
import { useMorePages } from '../../lib/morePages'
import { useAccountName } from '../../lib/accounts'
import { AccountTag } from '../../components/AccountTag'
import { useRecordVisit } from '../../lib/library'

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
        Sin sesión X no deja buscar. <Link to="/perfil?tab=accounts">Conecta una cuenta en tu perfil</Link> y vuelve a intentarlo.
      </span>
    </div>
  )
}

const profilesOf = (users: XSearch['users']) =>
  users.map((user) => ({
    username: user.username,
    full_name: user.name,
    biography: user.bio,
    is_verified: user.is_verified,
    profile_pic_url: user.avatar_url,
  }))

// People found, with the next pages as the end comes near.
const PagedPeople = ({ query, first }: { query: string; first: XSearch }) => {
  const more = useMorePages(
    first,
    (cursor) => xApi.search(query, 'people', cursor),
    (page) => page.users,
  )
  return (
    <>
      <ProfileList
        profiles={profilesOf([...first.users, ...more.items.filter((user) => !first.users.some((known) => known.id === user.id))])}
        pathFor={(username) => `/x/@${username}`}
      />
      <LoadMore hasMore={more.hasMore} loading={more.loading} error={more.error} onLoad={() => void more.loadMore()} />
    </>
  )
}

// Results of one X search, as posts or (people tab) profiles. With `limit`, only the first
// ones; without it, the next pages load on scrolling.
export const XSearchResults = ({ query, type, limit }: { query: string; type: SearchType; limit?: number }) => {
  const results = useApi<XSearch>(xApi.search(query, type))
  if (results.status === 'error' && ['account_required', 'session_expired'].includes(results.error.code ?? '')) {
    return <AccountNeeded state={results} />
  }
  return (
    <Async state={results} rows={3}>
      {(data) =>
        type === 'people' ? (
          limit ? (
            <ProfileList profiles={profilesOf(data.users.slice(0, limit))} pathFor={(username) => `/x/@${username}`} />
          ) : (
            <PagedPeople query={query} first={data} />
          )
        ) : limit ? (
          <PostList posts={data.posts.slice(0, limit)} empty="Sin resultados." />
        ) : (
          <PagedPostList
            initial={data.posts}
            cursor={data.next_cursor}
            pathFor={(cursor) => xApi.search(query, type, cursor)}
            empty="Sin resultados."
          />
        )
      }
    </Async>
  )
}

// Without an account X has no search, but its trends can be read by topic: the posts
// trending this week about what was searched.
export const XTopicPosts = ({ query, limit }: { query: string; limit?: number }) => {
  const posts = useApi<XTrending>(xApi.trending('week', 'es', { topic: query }))
  return (
    <Async state={posts} rows={2}>
      {(data) => (
        <PostList
          posts={limit ? data.posts.slice(0, limit) : data.posts}
          empty={`No hay posts en tendencia esta semana sobre «${query}».`}
        />
      )}
    </Async>
  )
}

export const XSearchPage = () => {
  const [params] = useSearchParams()
  const query = params.get('q')?.trim() ?? ''
  const [type, setType] = useTab(SEARCH_TABS)
  const account = useAccountName('x')
  const connected = account == null ? account : true
  useRecordVisit(
    'x',
    query && account !== undefined
      ? { kind: 'search', key: query, label: `«${query}»`, path: `/x/search?q=${encodeURIComponent(query)}`, account: account || null }
      : null,
  )

  if (!query) return <p className="empty">Escribe algo en el buscador.</p>
  if (connected === undefined) return null

  // Without an account X can't be searched: its trends about the word instead.
  if (!connected) {
    const path = xApi.trending('week', 'es', { topic: query })
    return (
      <>
        <header className="page-header">
          <p className="muted">Posts en tendencia esta semana sobre</p>
          <h1>{query}</h1>
          <p className="muted">
            Sin cuenta X no deja buscar, pero sí leer sus tendencias por tema.{' '}
            <Link to={`/x/trending?topic=${encodeURIComponent(query)}`}>Cambiar el periodo o el idioma</Link> ·{' '}
            <Link to="/perfil?tab=accounts">Conectar una cuenta</Link> para buscarlo todo.
          </p>
        </header>
        <XTopicPosts query={query} />
        <JsonLinks paths={[path]} />
      </>
    )
  }

  return (
    <>
      <header className="page-header">
        <h1>{query}</h1>
        <AccountTag username={account ?? ''} />
      </header>
      <Tabs tabs={SEARCH_TABS} current={type} onSelect={setType} sticky />
      <XSearchResults key={`${query}:${type}`} query={query} type={type} />
      <JsonLinks paths={[xApi.search(query, type)]} />
    </>
  )
}
