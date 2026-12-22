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
  if (profile.status !== 'success') return null
  const data = profile.data
  return (
    <ProfileList
      profiles={[{ username: data.username, full_name: data.name, biography: data.bio, is_verified: data.is_verified, profile_pic_url: data.avatar_url }]}
      pathFor={(name) => `/tiktok/@${name}`}
    />
  )
}

// TikTok's part of the all-networks results page. With a TikTok account it searches;
// without one it shows the account whose @name is what was typed.
export const TikTokSearchSection = ({ query, full = false }: { query: string; full?: boolean }) => {
  const connected = useTikTokAccount()
  if (connected == null) return null
  if (!connected) {
    return (
      <>
        <ExactProfile query={query} />
        <p className="hint-inline muted">
          Sin sesión TikTok no deja buscar: aquí sale la cuenta cuyo @nombre es «{query}», si existe.{' '}
          <Link to="/accounts">Conecta una cuenta de TikTok</Link> para buscar vídeos.
        </p>
      </>
    )
  }
  return (
    <>
      <TikTokSearchResults query={query} type="top" limit={full ? undefined : PREVIEW} />
      {!full && (
        <p className="see-more">
          <Link to={`/tiktok/search?q=${encodeURIComponent(query)}`}>Vídeos y usuarios en la búsqueda de TikTok →</Link>
        </p>
      )}
    </>
  )
}
