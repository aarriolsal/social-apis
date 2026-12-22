import { Link } from 'react-router'
import type { TikTokProfile } from '@social-apis/tiktok/api-types'
import { ProfileList } from '../../components/ProfileList'
import { tiktokApi, useApi } from '../../lib/api'
import { TikTokSearchResults } from './Search'
import { useTikTokAccount } from './shared'

const PREVIEW = 6

// The account whose @name is what was typed, if there is one.
const ExactProfile = ({ query }: { query: string }) => {
  const username = query.replace(/^@/, '')
  const valid = /^[A-Za-z0-9_.]{2,40}$/.test(username)
  const profile = useApi<TikTokProfile>(valid ? tiktokApi.user(username) : null)
  if (!valid || profile.status === 'error') return <p className="empty">Ninguna cuenta se llama @{username}.</p>
  if (profile.status !== 'success') return null
  const data = profile.data
  return (
    <ProfileList
      profiles={[{ username: data.username, full_name: data.name, biography: data.bio, is_verified: data.is_verified, profile_pic_url: data.avatar_url }]}
      pathFor={(name) => `/tiktok/@${name}`}
    />
  )
}

// With an account, both come from one TikTok search (the same request); without one,
// only the account with that @name.
export const TikTokProfileResults = ({ query }: { query: string; full?: boolean }) => {
  const connected = useTikTokAccount()
  if (connected == null) return null
  return connected ? <TikTokSearchResults query={query} type="top" show="users" /> : <ExactProfile query={query} />
}

export const TikTokPostResults = ({ query, full = false }: { query: string; full?: boolean }) => {
  const connected = useTikTokAccount()
  if (connected == null) return null
  if (!connected) {
    return (
      <p className="hint-inline muted">
        Sin sesión TikTok no deja buscar vídeos. <Link to="/accounts">Conecta una cuenta de TikTok</Link> para buscarlos.
      </p>
    )
  }
  return (
    <>
      <TikTokSearchResults query={query} type="top" show="videos" limit={full ? undefined : PREVIEW} />
      {full && (
        <p className="see-more">
          <Link to={`/tiktok/search?q=${encodeURIComponent(query)}`}>Vídeos y usuarios en la búsqueda de TikTok →</Link>
        </p>
      )}
    </>
  )
}

