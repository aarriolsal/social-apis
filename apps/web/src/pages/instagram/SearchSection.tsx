import { Link } from 'react-router'
import type { InstagramPopular, InstagramSearchUsers } from '@social-apis/instagram/api-types'
import { MediaGrid } from '../../components/MediaGrid'
import { ProfileList } from '../../components/ProfileList'
import { Async } from '../../components/States'
import { instagramApi, useApi } from '../../lib/api'
import { popularSlug } from '../../lib/format'
import { toGridItem } from './shared'

const PREVIEW_PROFILES = 3
const PREVIEW_REELS = 6

const toProfile = (username: string) => `/instagram/@${username}`

export const InstagramProfileResults = ({ query, full = false }: { query: string; full?: boolean }) => {
  const profiles = useApi<InstagramSearchUsers>(instagramApi.searchUsers(query))
  return (
    <Async state={profiles} rows={1}>
      {(data) => <ProfileList profiles={full ? data.profiles : data.profiles.slice(0, PREVIEW_PROFILES)} pathFor={toProfile} />}
    </Async>
  )
}

// Without login Instagram has no post search: its popular reels for the word stand in.
export const InstagramPostResults = ({ query, full = false }: { query: string; full?: boolean }) => {
  const slug = popularSlug(query)
  const popular = useApi<InstagramPopular>(slug ? instagramApi.popular(slug) : null)
  if (!slug) return <p className="empty">Instagram no tiene una página de populares para «{query}».</p>
  return (
    <Async state={popular} rows={1} notFound={<p className="empty">Instagram no tiene una página de populares para «{query}».</p>}>
      {(data) => (
        <>
          <MediaGrid items={(full ? data.reels : data.reels.slice(0, PREVIEW_REELS)).map(toGridItem)} empty="Sin reels para este tema." />
          {full && data.related.length > 0 && (
            <>
              <h3 className="subsection-title">Búsquedas relacionadas</h3>
              <ul className="chips">
                {data.related.map((related) => (
                  <li key={related.keyword}>
                    <Link to={`/search?q=${encodeURIComponent(related.keyword)}&tab=instagram`} className="chip">
                      {related.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
          {full && (
            <p className="see-more">
              <Link to={`/instagram/popular/${encodeURIComponent(slug)}`}>Abrir la página del tema en Instagram →</Link>
            </p>
          )}
        </>
      )}
    </Async>
  )
}

