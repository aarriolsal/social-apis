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

// Instagram's part of the all-networks results page: profiles and the keyword's
// popular reels; a preview, or everything (`full`) in the Instagram tab.
export const InstagramSearchSection = ({ query, full = false }: { query: string; full?: boolean }) => {
  const slug = popularSlug(query)
  const profiles = useApi<InstagramSearchUsers>(instagramApi.searchUsers(query))
  const popular = useApi<InstagramPopular>(slug ? instagramApi.popular(slug) : null)

  const profilesBlock = (
    <>
      <h3 className="subsection-title">Perfiles</h3>
      <Async state={profiles} rows={1}>
        {(data) => (
          <ProfileList profiles={full ? data.profiles : data.profiles.slice(0, PREVIEW_PROFILES)} pathFor={toProfile} />
        )}
      </Async>
    </>
  )

  const reelsBlock = (
    <>
      <h3 className="subsection-title">Reels populares</h3>
      <Async
        state={popular}
        rows={1}
        notFound={<p className="empty">Instagram no tiene una página de populares para «{query}».</p>}
      >
        {(data) => (
          <>
            <MediaGrid
              items={(full ? data.reels : data.reels.slice(0, PREVIEW_REELS)).map(toGridItem)}
              empty="Sin reels para este tema."
            />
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
          </>
        )}
      </Async>
    </>
  )

  // Previews lead with profiles; the full tab with the reels, which matter more there.
  return full ? (
    <>
      {reelsBlock}
      {profilesBlock}
      <p className="see-more">
        <Link to={`/instagram/popular/${encodeURIComponent(slug)}`}>Abrir la página del tema en la sección de Instagram →</Link>
      </p>
    </>
  ) : (
    <>
      {profilesBlock}
      {reelsBlock}
    </>
  )
}
