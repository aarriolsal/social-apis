import { Link } from 'react-router'
import type { XSearchUsers } from '@social-apis/x/api-types'
import { ProfileList } from '../../components/ProfileList'
import { Async } from '../../components/States'
import { useApi, xApi } from '../../lib/api'
import { XSearchResults, XTopicPosts } from './Search'
import { useXAccount } from './shared'

const PREVIEW = 3

const toProfile = (username: string) => `/x/@${username}`

export const XProfileResults = ({ query, full = false }: { query: string; full?: boolean }) => {
  const profiles = useApi<XSearchUsers>(xApi.searchUsers(query))
  return (
    <Async state={profiles} rows={1}>
      {(data) => (
        <ProfileList
          profiles={(full ? data.profiles : data.profiles.slice(0, PREVIEW)).map((profile) => ({
            username: profile.username,
            full_name: profile.name,
            biography: profile.bio,
            is_verified: profile.is_verified,
            profile_pic_url: profile.avatar_url,
          }))}
          pathFor={toProfile}
        />
      )}
    </Async>
  )
}

export const XPostResults = ({ query, full = false }: { query: string; full?: boolean }) => {
  const connected = useXAccount()
  if (connected == null) return null
  return (
    <>
      {connected ? (
        <XSearchResults query={query} type="top" limit={full ? undefined : PREVIEW} />
      ) : (
        <>
          <XTopicPosts query={query} limit={full ? undefined : PREVIEW} />
          {full && (
            <p className="hint-inline muted">
              Sin cuenta X no deja buscar: salen los posts en tendencia esta semana sobre «{query}».{' '}
              <Link to="/accounts">Conecta una cuenta de X</Link> para buscar todos.
            </p>
          )}
        </>
      )}
      {full && (
        <p className="see-more">
          <Link to={`/x/search?q=${encodeURIComponent(query)}`}>Abrir en la búsqueda de X →</Link>
        </p>
      )}
    </>
  )
}

