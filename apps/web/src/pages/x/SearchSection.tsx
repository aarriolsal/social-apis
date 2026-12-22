import { Link } from 'react-router'
import type { AccountStatus } from '@social-apis/browser/api-types'
import type { XSearchUsers, XUserPosts } from '@social-apis/x/api-types'
import { ProfileList } from '../../components/ProfileList'
import { Async } from '../../components/States'
import { ACCOUNTS_PATH, useApi, xApi } from '../../lib/api'
import { PostList } from './PostCard'
import { XSearchResults } from './Search'

const PREVIEW = 3

const toProfile = (username: string) => `/x/@${username}`

const LatestPosts = ({ username }: { username: string }) => {
  const posts = useApi<XUserPosts>(xApi.userPosts(username))
  return (
    <>
      <h3 className="subsection-title">Últimos posts de @{username}</h3>
      <Async state={posts} rows={2}>
        {(data) => <PostList posts={data.posts} empty="Sin publicaciones visibles." />}
      </Async>
    </>
  )
}

// X's part of the all-networks results page. With an X account connected it searches
// posts; without one, X cannot be searched and it shows the accounts whose @name is
// what was typed (and, in the X tab, their latest posts).
export const XSearchSection = ({ query, full = false }: { query: string; full?: boolean }) => {
  const accounts = useApi<{ accounts: AccountStatus[] }>(ACCOUNTS_PATH)
  const profiles = useApi<XSearchUsers>(xApi.searchUsers(query))
  const connected =
    accounts.status === 'success' && accounts.data.accounts.some((account) => account.network === 'x' && account.status === 'ok')

  return (
    <>
      <h3 className="subsection-title">Perfiles</h3>
      <Async state={profiles} rows={1}>
        {(data) => (
          <>
            <ProfileList
              profiles={data.profiles.map((profile) => ({
                username: profile.username,
                full_name: profile.name,
                biography: profile.bio,
                is_verified: profile.is_verified,
                profile_pic_url: profile.avatar_url,
              }))}
              pathFor={toProfile}
            />
            {full && !connected && data.profiles[0] && <LatestPosts username={data.profiles[0].username} />}
          </>
        )}
      </Async>
      {connected ? (
        <>
          <h3 className="subsection-title">Posts</h3>
          <XSearchResults query={query} type="top" limit={full ? undefined : PREVIEW} />
          {full && (
            <p className="see-more">
              <Link to={`/x/search?q=${encodeURIComponent(query)}`}>Recientes, personas y multimedia en la búsqueda de X →</Link>
            </p>
          )}
        </>
      ) : (
        accounts.status === 'success' && (
          <p className="hint-inline muted">
            Sin sesión X no deja buscar posts: aquí salen las cuentas cuyo @nombre es «{query}».{' '}
            <Link to="/accounts">Conecta una cuenta de X</Link> para buscar posts.
          </p>
        )
      )}
    </>
  )
}
